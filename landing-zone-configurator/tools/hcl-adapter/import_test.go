package main

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"
)

func TestUntrustedImport(t *testing.T) {
	for _, tc := range []struct{ source, format, code string }{
		{`company_name = "Training"`, "hcl", ""},
		{`company_name = "Café"`, "hcl", ""},
		{"company_name = \"bad\xff\"", "hcl", "syntax"},
		{`{"company_name":"Training","labels":{"literal":"# text"},"devops":null}`, "json", ""},
		{"x = 1\nx = 2", "hcl", "syntax"},
		{`{"x":1,"x":2}`, "json", "syntax"},
		{`secret = file("/etc/passwd")`, "hcl", "constant-values-only"},
		{`secret = var.private_key`, "hcl", "constant-values-only"},
		{`x = [for i in [1, 2] : [for j in [1, 2] : i]]`, "hcl", "constant-values-only"},
		{`{"company_name":"${file(\"/etc/passwd\")}"}`, "json", ""},
		{`resource "example" "secret" {}`, "hcl", "attributes-only"},
		{`x = "private-secret-marker`, "hcl", "syntax"},
		{strings.Repeat(" ", importLimit+1), "hcl", "too-large"},
		{`x = 1e99999999`, "hcl", "invalid-value"},
		{`{"x":1e99999999}`, "json", "invalid-value"},
		{`x = 1e-99999999`, "hcl", "invalid-value"},
		{`{"x":` + strings.Repeat("[", 40) + `1` + strings.Repeat("]", 40) + `}`, "json", "too-complex"},
	} {
		t.Run(tc.format+tc.code, func(t *testing.T) {
			var output bytes.Buffer
			if err := importInput(strings.NewReader(tc.source), &output, tc.format); err != nil {
				t.Fatal(err)
			}
			var result importResult
			if err := json.Unmarshal(output.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
			if tc.code == "" {
				if len(result.Issues) != 0 || result.Values["company_name"] == nil {
					t.Fatal("missing values")
				}
			} else {
				if len(result.Issues) == 0 || result.Issues[0].Code != tc.code || result.Values != nil {
					t.Fatal("wrong diagnostic")
				}
				if strings.Contains(output.String(), "private-secret-marker") || strings.Contains(output.String(), "/etc/passwd") {
					t.Fatal("input leaked in diagnostic")
				}
			}
		})
	}
}
