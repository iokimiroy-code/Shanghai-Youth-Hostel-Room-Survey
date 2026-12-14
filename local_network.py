"""仅为本机控制台的驿站请求选择 Windows 物理网卡，保留域名和 TLS 校验。"""
import ipaddress
import socket
import struct
import subprocess
import threading
import time

import requests
import urllib3

HOST = "qnyz.shyouth.net"
_lock = threading.Lock()
_expires = 0
_route = None
_options = None
_interface_expires = 0


def _socket_options():
    global _options, _interface_expires
    if time.monotonic() < _interface_expires:
        return _options
    command = """
    $ErrorActionPreference = 'Stop'
    $physical = (Get-NetAdapter -Physical | Where-Object Status -eq 'Up').ifIndex
    Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' |
      Where-Object InterfaceIndex -In $physical |
      Sort-Object { $_.RouteMetric + $_.InterfaceMetric } |
      Select-Object -First 1 -ExpandProperty InterfaceIndex
    """
    index = subprocess.check_output(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command],
        timeout=15, creationflags=subprocess.CREATE_NO_WINDOW,
    ).strip()
    if not index.isdigit():
        raise requests.ConnectionError("找不到可用网卡，请检查 Wi-Fi 或有线网络。")
    # Windows IP_UNICAST_IF 接收网络字节序的接口编号。
    _options = [(socket.IPPROTO_IP, 31, struct.pack("!I", int(index)))]
    _interface_expires = time.monotonic() + 300
    return _options


def _endpoint():
    global _route, _expires
    with _lock:
        if time.monotonic() < _expires:
            return _route
        options = _socket_options()
        # TUN 模式的系统 DNS 可能返回虚拟地址。通过相同网卡向阿里 DNS 查询真实地址。
        with urllib3.HTTPSConnectionPool("223.5.5.5", socket_options=options,
                                         ca_certs=requests.certs.where()) as dns:
            response = dns.request("GET", f"/resolve?name={HOST}&type=A",
                                   timeout=5, retries=False, redirect=False)
            if response.status != 200:
                raise requests.ConnectionError(f"驿站域名解析失败 HTTP {response.status}")
            for record in response.json().get("Answer", []):
                if record.get("type") == 1 and ipaddress.IPv4Address(record["data"]).is_global:
                    _route = record["data"], options
                    _expires = time.monotonic() + min(300, int(record["TTL"]))
                    return _route
            raise requests.ConnectionError("驿站域名没有可用的公网 IPv4 地址。")


class StationAdapter(requests.adapters.HTTPAdapter):
    def send(self, request, **kwargs):
        kwargs["proxies"] = {}
        request.headers["Host"] = HOST
        return super().send(request, **kwargs)

    def build_connection_pool_key_attributes(self, request, verify, cert=None):
        host, pool = super().build_connection_pool_key_attributes(request, verify, cert)
        try:
            address, options = _endpoint()
        except (urllib3.exceptions.HTTPError, subprocess.SubprocessError, ValueError, KeyError) as exc:
            raise requests.ConnectionError(f"驿站网络初始化失败 ({type(exc).__name__})") from exc
        host["host"] = address
        pool.update(server_hostname=HOST, assert_hostname=HOST, socket_options=options)
        return host, pool
