"""Offline adapter and Compose structure checks. No live API calls."""

import io
import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml


class Adapters(unittest.TestCase):
    def test_compose(self):
        config = yaml.safe_load(Path("../compose.yaml").read_text(encoding="utf-8"))
        services = config["services"]
        self.assertEqual(set(services), {"web", "api", "db", "worker"})
        self.assertEqual(
            services["worker"]["environment"], services["api"]["environment"]
        )
        self.assertEqual(
            services["worker"]["depends_on"]["api"]["condition"], "service_healthy"
        )
        for name in ("api", "db"):
            self.assertNotIn("ports", services[name])
        self.assertEqual(services["web"]["ports"], ["127.0.0.1:8080:80"])
        for name in ("api", "web"):
            root = Path("..") / services[name]["build"]
            self.assertTrue((root / "Dockerfile").is_file())
            self.assertIn(".env*", (root / ".dockerignore").read_text())

    @patch.dict(
        os.environ,
        CRM_OPENAI_KEY="synthetic",
        CRM_OPENAI_MODEL="mock",
        DB_PASSWORD="unused",
        JWT_SECRET_KEY="temporary-test-only-key-long-enough",
    )
    def test_responses(self):
        from app.routers.insights import generate
        from fastapi import HTTPException

        response = {
            "output": [
                {
                    "type": "message",
                    "content": [{"type": "output_text", "text": "Review renewal"}],
                }
            ]
        }
        with patch("app.routers.insights.urlopen") as send:
            send.return_value = io.BytesIO(json.dumps(response).encode())
            self.assertEqual(generate({"stage": "active"}), "Review renewal")
            req = send.call_args.args[0]
            self.assertEqual(req.full_url, "https://api.openai.com/v1/responses")
            self.assertFalse(json.loads(req.data)["store"])
            send.side_effect = TimeoutError()
            with self.assertRaises(HTTPException) as error:
                generate({})
            self.assertEqual(error.exception.status_code, 502)
