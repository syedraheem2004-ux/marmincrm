import os
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml


class Staging(unittest.TestCase):
    def test_blueprint(self):
        services = yaml.safe_load(Path("../render.yaml").read_text())["services"]
        self.assertEqual(len(services), 1)
        service = services[0]
        self.assertEqual(
            (service["plan"], service["branch"], service["autoDeployTrigger"]),
            ("free", "staging", "off"),
        )
        variables = {v["key"]: v for v in service["envVars"]}
        for key in ("DB_HOST", "DB_PASSWORD", "DB_USER", "UAT_ADMIN_PASSWORD"):
            self.assertIs(variables[key]["sync"], False)
            self.assertNotIn("value", variables[key])
        self.assertTrue(variables["JWT_SECRET_KEY"]["generateValue"])
        self.assertTrue(Path("../Dockerfile").is_file())

    @patch.dict(
        os.environ, DB_PASSWORD="dummy", JWT_SECRET_KEY="x" * 48, APP_ENV="test"
    )
    def test_staging_target(self):
        from app.core.config import Settings

        args = dict(
            APP_ENV="staging",
            DB_USER="uat_owner",
            DB_NAME="marmin_uat",
            DB_HOST="ep-demo-1.us-east-1.aws.neon.tech",
            DB_PORT=5432,
        )
        Settings(_env_file=None, **args)
        for bad in (
            dict(DB_HOST="localhost"),
            dict(DB_HOST="ep-demo-pooler.us-east-1.aws.neon.tech"),
            dict(DB_NAME="marmin_crm"),
            dict(DB_HOST="ep-test.aws.neon.tech.example.com"),
            dict(JWT_SECRET_KEY="short"),
        ):
            with self.assertRaises(ValueError):
                Settings(_env_file=None, **(args | bad))
