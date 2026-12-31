# Local Docker Compose on Windows

Start Docker Desktop in Linux container mode with Compose v2 available. Run the following from PowerShell. Preparation uses PowerShell's cryptographic RNG and does not require host Node.js or PostgreSQL.

```powershell
Set-Location E:\bulidup
if (Test-Path .env.docker) { throw 'Keep the existing .env.docker for its database volume.' }
$config = Get-Content .\.env.docker.example -Raw
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    foreach ($name in 'POSTGRES_PASSWORD', 'POSTGRES_APP_PASSWORD', 'BETTER_AUTH_SECRET') {
        $bytes = New-Object byte[] 32
        $rng.GetBytes($bytes)
        $hex = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        $config = $config.Replace("$name=", "$name=$hex")
    }
    Set-Content -Path .\.env.docker -Value $config -Encoding ascii
} finally {
    $rng.Dispose()
}
```

```powershell
docker compose --env-file .env.docker config --quiet
docker compose --env-file .env.docker up --build --detach --wait
docker compose --env-file .env.docker ps --all
Invoke-RestMethod http://localhost:3300/api/health
```

Open [http://localhost:3300](http://localhost:3300), create an account using a 12–128 character password, and select the personal workspace. Use `localhost`, not `127.0.0.1`, in the browser: Better Auth checks the exact configured origin. If port 3300 is occupied, set `APP_PORT` in the env file before startup and use the new port in both URLs. The app is published only on loopback. PostgreSQL is reachable as `db:5432` within Compose and does not publish a host port.

If the build stalls while fetching base images, check Docker Desktop's registry connectivity and proxy settings. Test the required pulls separately with `docker pull node:24.16.0-bookworm-slim` and `docker pull postgres:16-bookworm`, then rerun `up`.

The one-shot `migrate` service is expected to exit with code 0. It creates and verifies the restricted `last_piece_app` login, applies the full Drizzle journal (`0000`–`0007`), and applies the existing runtime grants. One database advisory lock serializes these operations across Compose migration runners. Do not run a separate migration CLI against this stack at the same time. The app receives only the restricted database connection. Its health endpoint checks process liveness; signing in checks the runtime database path. Simulation work runs in the Next.js process, with a 30-second shutdown grace period and the existing **Resume** workflow for abandoned jobs.

## Configuration

| Variable | Purpose |
|---|---|
| `APP_PORT` | Host loopback port, default `3300`; Compose derives `BETTER_AUTH_URL` from it. |
| `POSTGRES_PASSWORD` | Bootstrap and migration credential for this local volume. |
| `POSTGRES_APP_PASSWORD` | Separate restricted login password; Compose derives `DATABASE_URL`. Both database passwords must be distinct 64-character lowercase hex strings. |
| `BETTER_AUTH_SECRET` | Private session secret; use a separate random 64-character hex value. |
| `ASSISTANT_API_KEY`, `ASSISTANT_MODEL` | Optional application runtime credentials and compatible model. Leave blank for the existing provider-unavailable state. |
| `ASSISTANT_BASE_URL`, `ASSISTANT_ALLOW_REMOTE` | For OpenAI set `https://api.openai.com/v1` and `true` respectively. The default loopback provider address refers to the app container, not the Windows host; arbitrary remote or Docker host aliases are not accepted by the adapter. |
| `ASSISTANT_TIMEOUT_MS`, `ASSISTANT_STREAM`, `ASSISTANT_REQUESTS_PER_HOUR` | Optional provider timeout, streaming switch and per-member limit (defaults `8000`, `false`, `30`). |

Keep `.env.docker` private and retain it with the named volume. Changing its database passwords does not rotate an existing volume's credentials. Use `config --quiet` when checking configuration so rendered secrets are not printed. See the [AI provider guide](BUILDUP_INTEGRATIONS.md) for live verification; IDE credentials are not used by the application.

## Operate the stack

```powershell
# Inspect startup and migration logs
docker compose --env-file .env.docker logs --tail 100 db migrate app

# Restart running services using their existing configuration
docker compose --env-file .env.docker restart db app

# After configuration or source changes, reapply the stack instead of using restart
docker compose --env-file .env.docker up --build --detach --wait

# Remove containers and the network but keep the database volume
docker compose --env-file .env.docker down
```

**Destructive reset: the following permanently deletes this Compose project's local database volume, including accounts and business records.** Only run it when the data is disposable or backed up.

```powershell
docker compose --env-file .env.docker down --volumes
```
