"""Create a local custom-format archive without putting secrets in arguments."""

import os
from pathlib import Path
import subprocess
from datetime import datetime
from app.core.config import settings


def backup(folder):
    cfg = settings
    if (cfg.APP_ENV, cfg.DB_NAME) not in {
        ("development", "marmin_crm"),
        ("test", "postgres"),
    } or cfg.DB_HOST not in {"localhost", "127.0.0.1", "::1"}:
        raise ValueError(
            "Only local development and disposable test databases are supported"
        )
    dest = Path(folder).resolve()
    if dest.is_relative_to(Path(__file__).resolve().parents[3]):
        raise ValueError("Select a private directory outside the checkout")
    dest.mkdir(parents=True, exist_ok=True)
    archive = dest / datetime.now().strftime("marmin-%Y%m%d-%H%M%S-%f.dump")
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("PG")}
    env.update(PGPASSWORD=cfg.DB_PASSWORD)
    with archive.open("xb") as stream:
        subprocess.run(
            [
                "pg_dump",
                "-w",
                "-Fc",
                "-h",
                cfg.DB_HOST,
                "-p",
                str(cfg.DB_PORT),
                "-U",
                cfg.DB_USER,
                cfg.DB_NAME,
            ],
            stdout=stream,
            check=True,
            env=env,
        )
    subprocess.run(
        ["pg_restore", "--list", str(archive)], stdout=subprocess.DEVNULL, check=True
    )
    return archive


if __name__ == "__main__":
    print(backup(Path.home() / "MarminBackups"))
