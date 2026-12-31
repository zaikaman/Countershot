"""Linux account worker. Install the network restriction before loading any model."""
import ctypes
import errno
from pathlib import Path
import runpy
import socket
import sys


def offline():
    lib = ctypes.CDLL("libseccomp.so.2")
    ptr, uint = ctypes.c_void_p, ctypes.c_uint
    lib.seccomp_init.argtypes = [uint]
    lib.seccomp_init.restype = ptr
    lib.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
    lib.seccomp_rule_add.argtypes = [ptr, uint, ctypes.c_int, uint]
    lib.seccomp_load.argtypes = [ptr]
    lib.seccomp_release.argtypes = [ptr]
    lib.seccomp_release.restype = None
    policy = lib.seccomp_init(0x7fff0000)  # SCMP_ACT_ALLOW
    if not policy:
        raise RuntimeError()
    try:
        deny = 0x00050000 | errno.EPERM  # SCMP_ACT_ERRNO
        for name in (b"socket", b"connect", b"bind", b"listen", b"accept", b"accept4",
                     b"sendto", b"sendmsg", b"sendmmsg", b"io_uring_setup"):
            syscall = lib.seccomp_syscall_resolve_name(name)
            if syscall < 0 or lib.seccomp_rule_add(policy, deny, syscall, 0):
                raise RuntimeError()
        if lib.seccomp_load(policy):
            raise RuntimeError()
    finally:
        lib.seccomp_release(policy)
    # Verify in this process before reading even the request header.
    for family in (socket.AF_INET, socket.AF_INET6, socket.AF_UNIX):
        try:
            with socket.socket(family):
                raise RuntimeError()
        except PermissionError as error:
            if error.errno != errno.EPERM:
                raise


if __name__ == "__main__":
    try:
        if len(sys.argv) != 2 or sys.platform != "linux":
            raise RuntimeError()
        offline()
        runpy.run_path(str(Path(__file__).with_name("memory-models.py")), run_name="__main__")
    except Exception:
        sys.exit(1)
