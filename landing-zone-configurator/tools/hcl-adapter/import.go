package main

import (
	"encoding/json"
	"errors"
	"io"
	"math"
	"sort"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclparse"
	"github.com/hashicorp/hcl/v2/hclsyntax"
	"github.com/zclconf/go-cty/cty"
	ctyjson "github.com/zclconf/go-cty/cty/json"
)

const importLimit = 256 * 1024

type importIssue struct {
	Code   string `json:"code"`
	Line   int    `json:"line,omitempty"`
	Column int    `json:"column,omitempty"`
}
type importResult struct {
	Values map[string]json.RawMessage `json:"values,omitempty"`
	Issues []importIssue              `json:"issues,omitempty"`
}

type importExpressionGuard struct {
	nodes, depth int
	complex      bool
}

func (g *importExpressionGuard) Enter(node hclsyntax.Node) hcl.Diagnostics {
	g.nodes++
	g.depth++
	code := ""
	if g.nodes > 10000 || g.depth > 32 {
		g.complex = true
		code = "too-complex"
	}
	switch node.(type) {
	case *hclsyntax.ForExpr, *hclsyntax.SplatExpr, *hclsyntax.TemplateJoinExpr, *hclsyntax.FunctionCallExpr:
		code = "constant-values-only"
	}
	if code == "" {
		return nil
	}
	rangeValue := node.Range()
	return hcl.Diagnostics{&hcl.Diagnostic{Severity: hcl.DiagError, Summary: code, Subject: &rangeValue}}
}
func (g *importExpressionGuard) Exit(hclsyntax.Node) hcl.Diagnostics { g.depth--; return nil }

// Diagnostic text can quote input, including a secret. Emit fixed codes and
// positions only. Values are returned only after every expression is evaluated.
func importInput(input io.Reader, output io.Writer, format string) error {
	encode := func(value importResult) error { return json.NewEncoder(output).Encode(value) }
	source, err := io.ReadAll(io.LimitReader(input, importLimit+1))
	if err != nil || len(source) > importLimit {
		return encode(importResult{Issues: []importIssue{{Code: "too-large"}}})
	}
	parser := hclparse.NewParser()
	var file *hcl.File
	var diagnostics hcl.Diagnostics
	switch format {
	case "hcl":
		file, diagnostics = parser.ParseHCL(source, "import.tfvars")
	case "json":
		file, diagnostics = parser.ParseJSON(source, "import.tfvars.json")
	default:
		return encode(importResult{Issues: []importIssue{{Code: "format"}}})
	}
	failure := func(code string, diagnostics hcl.Diagnostics) error {
		issues := []importIssue{}
		for _, diagnostic := range diagnostics {
			if diagnostic.Severity != hcl.DiagError {
				continue
			}
			issue := importIssue{Code: code}
			if diagnostic.Subject != nil {
				issue.Line = diagnostic.Subject.Start.Line
				issue.Column = diagnostic.Subject.Start.Column
			}
			issues = append(issues, issue)
			if len(issues) == 20 {
				break
			}
		}
		return encode(importResult{Issues: issues})
	}
	if diagnostics.HasErrors() {
		return failure("syntax", diagnostics)
	}
	attributes, diagnostics := file.Body.JustAttributes()
	if diagnostics.HasErrors() {
		if format == "json" {
			return failure("syntax", diagnostics)
		}
		return failure("attributes-only", diagnostics)
	}
	values := map[string]json.RawMessage{}
	names := make([]string, 0, len(attributes))
	for name := range attributes {
		names = append(names, name)
	}
	sort.Strings(names)
	guard := &importExpressionGuard{}
	nodes := 0
	for _, name := range names {
		if expression, ok := attributes[name].Expr.(hclsyntax.Expression); ok {
			diagnostics := hclsyntax.Walk(expression, guard)
			if diagnostics.HasErrors() {
				code := "constant-values-only"
				if guard.complex {
					code = "too-complex"
				}
				return failure(code, diagnostics)
			}
		}
		value, diagnostics := attributes[name].Expr.Value(nil)
		if diagnostics.HasErrors() {
			return failure("constant-values-only", diagnostics)
		}
		// Bound literal data before cty's JSON serialization can expand a huge
		// exponent or deeply nested JSON into an unbounded allocation.
		code := "invalid-value"
		err := cty.Walk(value, func(path cty.Path, current cty.Value) (bool, error) {
			nodes++
			if len(path) > 32 || nodes > 100000 {
				code = "too-complex"
				return false, errors.New("bounded import")
			}
			if current.IsKnown() && !current.IsNull() && current.Type() == cty.Number {
				original := current.AsBigFloat()
				number, _ := original.Float64()
				if math.IsInf(number, 0) || math.IsNaN(number) || (number == 0 && original.Sign() != 0) {
					return false, errors.New("bounded number")
				}
			}
			return true, nil
		})
		if err != nil {
			return encode(importResult{Issues: []importIssue{{Code: code}}})
		}
		encoded, err := ctyjson.Marshal(value, value.Type())
		if err != nil {
			return encode(importResult{Issues: []importIssue{{Code: "invalid-value"}}})
		}
		values[name] = encoded
	}
	return encode(importResult{Values: values})
}
