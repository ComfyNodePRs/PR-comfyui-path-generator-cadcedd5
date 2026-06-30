# Getting Started

You need a ComfyUI install and about a minute. There's no API key and nothing to `pip install` - the node is pure Python and JavaScript.

## 1. Install the Node

**Option A: ComfyUI Manager (recommended)**

Open ComfyUI, go to Manager, search "Path Generator", click Install.

**Option B: Comfy Registry CLI**

```bash
comfy node install path-generator
```

**Option C: Manual**

Clone into your `custom_nodes/` folder:

```bash
cd ComfyUI/custom_nodes/
git clone https://github.com/alexmunteanu/comfyui-path-generator.git comfyui_path_generator
```

Restart ComfyUI.

## 2. First Run

1. Restart ComfyUI so it picks up the new node.
2. Double-click the canvas, search "Path Generator".
3. The node opens with a few starter segments (project, shot, prefix, suffix). Type values into them and the resolved path updates live on the node.
4. Connect the **path**, **folder_path**, or **filename** output to any node that takes a string path (a Save Image path, a custom saver, etc.).

That's it. For the full segment system - folder hierarchy, chaining, connecting upstream values, sequence and frame padding - see the [Usage Guide](usage.md).
