import socket
import time
from typing import List, Optional
from backend.app.models.connection import DiagnosticCheck, DiagnosticResult, ConnectionConfig

def run_network_diagnostics(
    host: Optional[str],
    port: Optional[int],
    timeout_sec: float = 3.0
) -> List[DiagnosticCheck]:
    checks: List[DiagnosticCheck] = []

    if not host:
        checks.append(DiagnosticCheck(
            name="Host Configuration",
            status="failed",
            message="No host provided in connection configuration.",
            details="Host parameter is empty or None."
        ))
        return checks

    # 1. DNS / Host Resolution
    t0 = time.time()
    resolved_ip = None
    try:
        resolved_ip = socket.gethostbyname(host)
        latency = (time.time() - t0) * 1000
        checks.append(DiagnosticCheck(
            name="DNS / Host Resolution",
            status="ok",
            latency_ms=round(latency, 2),
            message=f"Host resolved successfully to {resolved_ip}",
            details=f"Query time: {round(latency, 2)}ms"
        ))
    except Exception as e:
        latency = (time.time() - t0) * 1000
        checks.append(DiagnosticCheck(
            name="DNS / Host Resolution",
            status="failed",
            latency_ms=round(latency, 2),
            message=f"Cannot resolve hostname '{host}'",
            details=str(e)
        ))
        return checks

    # 2. Port Reachability
    if port:
        t0 = time.time()
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(timeout_sec)
        try:
            res = s.connect_ex((resolved_ip, port))
            latency = (time.time() - t0) * 1000
            if res == 0:
                checks.append(DiagnosticCheck(
                    name=f"Port {port} Reachability",
                    status="ok",
                    latency_ms=round(latency, 2),
                    message=f"Port {port} on {resolved_ip} is open and responding.",
                    details=f"TCP connect established in {round(latency, 2)}ms"
                ))
            else:
                checks.append(DiagnosticCheck(
                    name=f"Port {port} Reachability",
                    status="failed",
                    latency_ms=round(latency, 2),
                    message=f"Port {port} on {host} ({resolved_ip}) is closed or unreachable.",
                    details=f"Socket connect returned error code: {res}"
                ))
        except Exception as e:
            latency = (time.time() - t0) * 1000
            checks.append(DiagnosticCheck(
                name=f"Port {port} Reachability",
                status="failed",
                latency_ms=round(latency, 2),
                message=f"Network error trying to reach {host}:{port}",
                details=str(e)
            ))
        finally:
            s.close()

    return checks

def generate_troubleshooting_tips(connector_type: str, checks: List[DiagnosticCheck], host: Optional[str], port: Optional[int]) -> List[str]:
    tips: List[str] = []
    failed_checks = [c for c in checks if c.status == "failed"]
    if not failed_checks:
        tips.append("All diagnostic checks passed. Connection is ready for use.")
        return tips

    failed_names = [c.name.lower() for c in failed_checks]

    if any("dns" in n for n in failed_names):
        tips.append(f"Verify the hostname '{host}'. For local development, try 'localhost' or '127.0.0.1'.")
        tips.append("If running inside Docker or WSL, ensure you use 'host.docker.internal' or the WSL vEthernet IP.")
        tips.append("Check that your system's DNS settings and VPN connections are not intercepting the lookup.")

    if any("port" in n for n in failed_names):
        tips.append(f"Verify that the {connector_type.upper()} server daemon/service is actually running.")
        tips.append(f"Check if port {port} is occupied by another application or if Windows Firewall is blocking inbound connections.")
        tips.append("If using Docker, verify port mappings in docker-compose.yml or 'docker ps' (e.g., -p 5432:5432).")
        tips.append("If using WSL, ensure the port forwarding from Windows to WSL is configured.")

    if any("auth" in n or "handshake" in n for n in failed_names):
        tips.append(f"Verify your username and password for {connector_type.upper()}.")
        tips.append("Check if the database user has host access permissions (e.g. 'user'@'%' or 'user'@'localhost').")
        tips.append("Verify if SSL/TLS is required or if SSL mode needs to be toggled.")

    if any("database" in n for n in failed_names):
        tips.append("Verify that the target database name exists and is spelled correctly.")
        tips.append("Check that the user account has CONNECT and SELECT privileges on this database.")

    return tips
