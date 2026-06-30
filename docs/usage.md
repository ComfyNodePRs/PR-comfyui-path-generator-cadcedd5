# Usage Guide

The Path Generator builds an output path from a list of **segments** you define in the node's editor, plus a handful of options. The resolved path updates live as you type.

## The Segment Editor

Most of the node is the segment editor. Each row is one segment with three fields:

- **Type**: `Folder`, `Prefix`, or `Suffix`
- **Name**: the segment's identifier (also the name of its input slot - see [Connecting Inputs](#connecting-inputs))
- **Value**: the text the segment contributes to the path

Editor actions:

- **Add segment**: adds a new row
- **Delete segment**: click delete, then confirm with the inline **Yes / No** buttons
- **Rename**: edit the Name field - the matching input slot is renamed in place and any connection is preserved
- **Reorder**: drag a row to a new position - connections are preserved
- **Chain link** (folder segments): toggles whether a folder segment links to the one before it (see [Folder Chaining](#folder-chaining))

### Segment Types

- **Folder** segments build the folder hierarchy. Each folder value becomes a directory level. Folder values are *also* added to the filename (see [How the Path Is Built](#how-the-path-is-built)).
- **Prefix** segments are prepended to the filename.
- **Suffix** segments are appended to the filename.

## Static Inputs

### output_folder

The base output folder, relative to ComfyUI's output directory. Leave it empty for the default. Use the **Browse** button to pick a folder from a directory browser instead of typing.

### delimiter

The separator used to join filename parts (and chained folder values). Default: `_`. Slashes are stripped (a delimiter can't create a new path level).

### sequence

When on, the filename is wrapped as its own subfolder: `.../shot` becomes `.../shot/shot`. Useful for per-shot output folders.

### frame_padding

When on, `.%04d` is appended to the filename - the standard pattern for image sequences (`comp.0001.png`, etc.).

## Connecting Inputs

Every segment has a matching **input slot** named after the segment. Wire an upstream node's string output into that slot and the segment's value comes from upstream, overriding whatever is typed in the Value field.

- The live preview reads connected values in real time and reflects them on the node.
- A connected input that resolves to an empty string is treated like an empty segment (it contributes nothing - no placeholder is inserted).

This lets you drive path parts from other nodes - a frame counter, a model name, a metadata string - while keeping the rest of the path fixed.

## Outputs

| Output | What it is |
|--------|------------|
| `path` | The full path: folder portion + filename |
| `folder_path` | Just the folder portion |
| `filename` | Just the filename portion |

Connect whichever a downstream node needs.

## How the Path Is Built

1. **Folder hierarchy**: each folder segment's value becomes a directory level under `output_folder`.
2. **Filename**: built from `prefixes + all folder values + suffixes`, joined by the delimiter.
3. **Sequence**: if on, the filename is appended as an extra subfolder level.
4. **Frame padding**: if on, `.%04d` is appended to the filename.
5. Values are sanitized (trimmed, slashes removed) and the final path is normalized (collapses `//`, resolves `.`/`..`, strips trailing slashes, preserves a drive letter).

### Example

Segments: `project` (Folder) = `MyShow`, `shot` (Folder) = `sh010`, `comp` (Prefix) = `comp`, `ver` (Suffix) = `v001`.
`output_folder` = `renders`, `delimiter` = `_`.

```
folder_path = renders/MyShow/sh010
filename    = comp_MyShow_sh010_v001
path        = renders/MyShow/sh010/comp_MyShow_sh010_v001
```

### Sequence Example

Segments: `shot` (Folder) = `sh010`. `output_folder` = `out`, `sequence` = on.

```
folder_path = out/sh010/sh010
filename    = sh010
path        = out/sh010/sh010/sh010
```

### Frame Padding Example

Segments: `shot` (Folder) = `sh010`, `comp` (Prefix) = `comp`. `output_folder` = `out`, `frame_padding` = on.

```
folder_path = out/sh010
filename    = comp_sh010.%04d
path        = out/sh010/comp_sh010.%04d
```

## Folder Chaining

Toggling the chain link on a folder segment links it to the previous folder segment, joining their values together with the delimiter (e.g. `sh010` linked after `MyShow` yields a combined `MyShow_sh010` folder name). Use it when you want several pieces of metadata to live in one folder level rather than nested levels.

## Live Preview

The resolved path is drawn on the node and updates as you type or as connected values change. The preview refresh is throttled so dragging a connected value upstream stays responsive.
