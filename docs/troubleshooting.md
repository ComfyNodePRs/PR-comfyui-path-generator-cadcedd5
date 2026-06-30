# Troubleshooting

## Node not found after install

If ComfyUI can't find the node:

1. Check that the folder is named `comfyui_path_generator` inside `custom_nodes/`.
2. Verify `__init__.py` exists in the folder.
3. Check the ComfyUI console for import errors at startup.
4. Make sure you're running a ComfyUI version that supports V3 nodes (2025+).

## Live preview isn't updating

The preview updates as you type and as connected values change. If it looks stale:

- Click elsewhere on the canvas to let the node redraw.
- If a value comes from a connected input, confirm the upstream node actually has a value - an empty upstream resolves to an empty segment.

## A connected input shows nothing in the path

A connected input that resolves to an empty string is intentionally treated as empty - it contributes nothing and no placeholder is inserted. Confirm the upstream node outputs a non-empty string.

## The Browse button doesn't open a folder list

The Browse button calls a backend route to list directories. If nothing happens:

- Check the ComfyUI console for an error on `/path_generator/browse_folders`.
- On restricted systems, folders you don't have permission to read are skipped.
- You can always type the `output_folder` value manually instead.

## The output path isn't where I expected

`output_folder` is interpreted **relative to ComfyUI's output directory**, not an absolute system path (unless you type an absolute path with a drive letter). Leave it empty to use the default output directory.

Also note that path values are sanitized: slashes inside a segment value are stripped, so a segment can't introduce extra path levels - use separate Folder segments for additional levels.

## A segment's input slot didn't appear or has the wrong name

Input slots are named after their segment. If a slot looks out of sync:

1. Edit the segment's Name field - the slot renames in place.
2. If you renamed or reordered segments while a connection was live, the connection is preserved automatically; reload the workflow if a slot looks orphaned.

## Renaming or reordering segments dropped a connection

Connections are preserved across rename and reorder. If one is lost, reconnect it and save the workflow - the configuration is stored with the node and restored on load.
