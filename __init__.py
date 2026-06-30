"""
ComfyUI Path Generator Node
Configurable output path generator with dynamic segments and live preview.
© 2026 Created with ❤️ by Alex Munteanu | alexmunteanu.com
"""

VERSION = "0.3.3"

WEB_DIRECTORY = "./js"

from .path_generator_node import comfy_entrypoint

try:
    from server import PromptServer
    from aiohttp import web
    import folder_paths
    import os
    import sys
    import string

    def _list_drives():
        """List available drive letters on Windows, or ['/'] on Unix."""
        if sys.platform == "win32":
            drives = []
            for letter in string.ascii_uppercase:
                root = letter + ":\\"
                if os.path.exists(root):
                    drives.append(letter + ":")
            return drives
        return ["/"]

    @PromptServer.instance.routes.get("/path_generator/browse_folders")
    async def browse_folders(request):
        target = request.query.get("path", "")
        if not target:
            drives = _list_drives()
            output_dir = folder_paths.get_output_directory().replace("\\", "/")
            return web.json_response({
                "dirs": drives,
                "current": "",
                "is_roots": True,
                "output_dir": output_dir,
            })
        target = os.path.normpath(target)
        if not os.path.isdir(target):
            return web.json_response({"dirs": [], "current": target})
        try:
            dirs = sorted(
                d for d in os.listdir(target)
                if os.path.isdir(os.path.join(target, d)) and not d.startswith(".")
            )
        except PermissionError:
            dirs = []
        return web.json_response({
            "dirs": dirs,
            "current": target.replace("\\", "/"),
        })

except ImportError:
    pass
