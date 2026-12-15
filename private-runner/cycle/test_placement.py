import unittest
from uuid import uuid4

from placement import resolve


class Placement(unittest.TestCase):
    def setUp(self):
        self.project = str(uuid4())
        self.area = str(uuid4())
        self.binding = {"platform": {"cluster": "test"}}
        self.pool = dict(project_id=str(uuid4()), network_area_id=self.area,
                         region="eu01", hosts={"runner-1": "10.1.1.8"})
        self.routes = dict(clusters={"k": dict(name="test", project_id=self.project,
                                               region="eu01", network_area_id=self.area)},
                           pools={"primary": self.pool})

    def test_exact(self):
        result = resolve(self.routes, self.binding, "k", self.project)
        self.assertEqual(result["pool"], self.pool)
        self.assertEqual(result["area"], self.area)
        self.assertEqual(resolve(self.routes, result, "k", self.project), result)
        self.assertNotIn("pool", self.binding)

    def test_mismatch(self):
        for patch in (dict(region="eu02"), dict(network_area_id=str(uuid4())),
                      dict(hosts={}), dict(hosts={"runner": "8.8.8.8"})):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                resolve({**self.routes, "pools": {"x": {**self.pool, **patch}}},
                        self.binding, "k", self.project, "x")

    def test_no_rebinding(self):
        for patch in (dict(area=str(uuid4())), dict(platform={"cluster": "other"}),
                      dict(pool={**self.pool, "project_id": str(uuid4())})):
            with self.assertRaises(ValueError):
                resolve(self.routes, {**self.binding, **patch}, "k", self.project)
        with self.assertRaises(ValueError):
            resolve(self.routes, self.binding, "k", str(uuid4()))
        with self.assertRaises(ValueError):
            resolve(self.routes, self.binding, "public", self.project)

    def test_ambiguous(self):
        self.routes["pools"]["other"] = {**self.pool, "project_id": str(uuid4())}
        with self.assertRaises(ValueError):
            resolve(self.routes, self.binding, "k", self.project)
        self.assertEqual(resolve(self.routes, self.binding, "k", self.project, "primary")["pool"], self.pool)
