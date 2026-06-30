/*
 * Path Generator Node — UI customization
 * © 2026 Created with ❤️ by Alex Munteanu | alexmunteanu.com
 */
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

/* Constants */
var SEGMENT_TYPES = ["folder", "prefix", "suffix"];
var TYPE_LABELS = { folder: "F", prefix: "P", suffix: "S" };
var TYPE_COLORS = { folder: "#6366f1", prefix: "#22c55e", suffix: "#f59e0b" };
var NODE_BG = "#2d1b4e";
var NODE_COLOR = "#4a2d7a";
var STATIC_INPUTS = ["output_folder", "config", "delimiter", "sequence", "frame_padding"];

/* Check if a named input slot is connected */
function _isConnected(node, name) {
    if (!node.inputs) return false;
    for (var k = 0; k < node.inputs.length; k++) {
        if (node.inputs[k].name === name && node.inputs[k].link != null) return true;
    }
    return false;
}

/* Read the value from a connected source node's widget (best-effort).
   Returns the string value or null if not readable. */
function _getConnectedValue(node, name) {
    if (!node.inputs || !node.graph) return null;
    for (var k = 0; k < node.inputs.length; k++) {
        var inp = node.inputs[k];
        if (inp.name !== name || inp.link == null) continue;
        var linkInfo = node.graph.links ? node.graph.links[inp.link] : null;
        if (!linkInfo) return null;
        var srcNode = node.graph.getNodeById(linkInfo.origin_id);
        if (!srcNode || !srcNode.widgets) return null;
        var srcSlot = linkInfo.origin_slot;
        /* Try matching widget name to output name */
        if (srcNode.outputs && srcNode.outputs[srcSlot]) {
            var outName = srcNode.outputs[srcSlot].name;
            for (var w = 0; w < srcNode.widgets.length; w++) {
                if (srcNode.widgets[w].name === outName) {
                    var v = srcNode.widgets[w].value;
                    return v != null ? String(v) : null;
                }
            }
        }
        /* Fallback: single widget + single output */
        if (srcNode.widgets.length === 1 && srcNode.outputs && srcNode.outputs.length === 1) {
            var v = srcNode.widgets[0].value;
            return v != null ? String(v) : null;
        }
        return null;
    }
    return null;
}

/* Rename an input slot in place without breaking its connection */
function _renameInputSlot(node, oldName, newName) {
    if (!node.inputs) return;
    for (var k = 0; k < node.inputs.length; k++) {
        if (node.inputs[k].name === oldName) {
            node.inputs[k].name = newName;
            break;
        }
    }
    node.setDirtyCanvas(true, true);
}

/* Sync dynamic input slots to match current segments.
   Saves full link origin info before removing, then re-creates connections. */
function _syncInputSlots(node, segments) {
    /* Save origin info for each connected dynamic slot (keyed by name) */
    var savedLinks = {};
    if (node.inputs && node.graph) {
        for (var k = 0; k < node.inputs.length; k++) {
            var inp = node.inputs[k];
            if (STATIC_INPUTS.indexOf(inp.name) === -1 && inp.link != null) {
                var li = node.graph.links ? node.graph.links[inp.link] : null;
                if (li) {
                    savedLinks[inp.name] = { origin_id: li.origin_id, origin_slot: li.origin_slot };
                }
            }
        }
    }
    /* Remove all dynamic slots (this destroys links) */
    if (node.inputs) {
        for (var k = node.inputs.length - 1; k >= 0; k--) {
            if (STATIC_INPUTS.indexOf(node.inputs[k].name) === -1) {
                node.removeInput(k);
            }
        }
    }
    /* Add slots in segment order */
    for (var k = 0; k < segments.length; k++) {
        node.addInput(segments[k].name, "STRING");
    }
    /* Re-create connections by name */
    if (node.graph) {
        for (var k = 0; k < node.inputs.length; k++) {
            var inp = node.inputs[k];
            if (savedLinks.hasOwnProperty(inp.name)) {
                var info = savedLinks[inp.name];
                var srcNode = node.graph.getNodeById(info.origin_id);
                if (srcNode) {
                    srcNode.connect(info.origin_slot, node, k);
                }
            }
        }
    }
    node.setDirtyCanvas(true, true);
}

/* Normalize a path: collapse //, resolve . and .., strip trailing / */
function _normalize(path) {
    if (!path) return path;
    path = path.replace(/\\/g, "/");
    var drive = "";
    if (path.length >= 2 && path.charAt(1) === ":") {
        drive = path.substring(0, 2);
        path = path.substring(2);
    }
    path = path.replace(/\/+/g, "/");
    var parts = path.split("/");
    var resolved = [];
    for (var i = 0; i < parts.length; i++) {
        if (parts[i] === "." || parts[i] === "") continue;
        if (parts[i] === "..") { if (resolved.length > 0) resolved.pop(); continue; }
        resolved.push(parts[i]);
    }
    var result = resolved.join("/");
    if (drive) result = result ? drive + "/" + result : drive + "/";
    return result;
}

/* Path building (mirrors Python logic, supports chain links) */
function buildPath(outputFolder, segments, delimiter, sequence, framePadding) {
    /* Sanitize inputs */
    if (outputFolder) outputFolder = outputFolder.replace(/\\/g, "/").trim().replace(/\/+$/g, "");
    delimiter = (delimiter || "").replace(/[\/\\]/g, "");
    function _clean(v) { return v ? v.trim().replace(/[\/\\]/g, "") : ""; }
    /* Sort into typed arrays with cleaned values */
    var folderSegs = [], prefixSegs = [], suffixSegs = [];
    for (var i = 0; i < segments.length; i++) {
        var s = segments[i];
        var cs = { type: s.type, value: _clean(s.value), linked: s.linked };
        if (s.type === "folder") folderSegs.push(cs);
        else if (s.type === "prefix") prefixSegs.push(cs);
        else if (s.type === "suffix") suffixSegs.push(cs);
    }
    /* Group folder segments into chains */
    var chains = [], cur = [];
    for (var i = 0; i < folderSegs.length; i++) {
        if (i > 0 && folderSegs[i].linked && cur.length > 0) {
            cur.push(folderSegs[i]);
        } else {
            if (cur.length > 0) chains.push(cur);
            cur = [folderSegs[i]];
        }
    }
    if (cur.length > 0) chains.push(cur);
    /* Build folder path from chains */
    var folderPathParts = [];
    for (var c2 = 0; c2 < chains.length; c2++) {
        var chain = chains[c2];
        if (chain[0].value) folderPathParts.push(chain[0].value);
        if (chain.length > 1) {
            var cv = [];
            for (var j = 0; j < chain.length; j++) if (chain[j].value) cv.push(chain[j].value);
            if (cv.length > 1) folderPathParts.push(cv.join(delimiter));
        }
    }
    /* Filename: prefixes + ALL folder values + suffixes */
    var folderValues = [], prefixValues = [], suffixValues = [];
    for (var i = 0; i < folderSegs.length; i++) if (folderSegs[i].value) folderValues.push(folderSegs[i].value);
    for (var i = 0; i < prefixSegs.length; i++) if (prefixSegs[i].value) prefixValues.push(prefixSegs[i].value);
    for (var i = 0; i < suffixSegs.length; i++) if (suffixSegs[i].value) suffixValues.push(suffixSegs[i].value);
    var parts = prefixValues.concat(folderValues).concat(suffixValues);
    var filename = parts.length > 0 ? parts.join(delimiter) : "";
    var pathParts = [];
    if (outputFolder) pathParts.push(outputFolder);
    for (var i = 0; i < folderPathParts.length; i++) pathParts.push(folderPathParts[i]);
    if (sequence && filename) pathParts.push(filename);
    if (filename) {
        var fn = filename;
        if (framePadding) fn += ".%04d";
        pathParts.push(fn);
    }
    return _normalize(pathParts.join("/"));
}

/* Dialog helper (Electron-compatible) */
function _showDialog(title, initialValue, placeholder, buttonLabel, onSave) {
    var overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;";
    var box = document.createElement("div");
    box.style.cssText = "background:#2a2a3e;border:1px solid #555;border-radius:8px;padding:20px;min-width:280px;color:#ddd;font-family:sans-serif;";
    var label = document.createElement("div");
    label.textContent = title;
    label.style.cssText = "margin-bottom:10px;font-size:13px;";
    var input = document.createElement("input");
    input.type = "text";
    input.value = initialValue || "";
    if (placeholder) input.placeholder = placeholder;
    input.style.cssText = "width:100%;box-sizing:border-box;padding:8px;background:#1a1a2e;border:1px solid #555;border-radius:4px;color:#eee;font-size:13px;outline:none;font-family:monospace;";
    var btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;justify-content:flex-end;gap:8px;margin-top:12px;";
    var cancelBtn = document.createElement("button");
    cancelBtn.textContent = "Cancel";
    cancelBtn.style.cssText = "padding:6px 14px;background:#444;border:none;border-radius:4px;color:#ccc;cursor:pointer;font-size:12px;";
    var saveBtn = document.createElement("button");
    saveBtn.textContent = buttonLabel || "OK";
    saveBtn.style.cssText = "padding:6px 14px;background:#6366f1;border:none;border-radius:4px;color:#fff;cursor:pointer;font-size:12px;";
    function close() { document.body.removeChild(overlay); }
    cancelBtn.onclick = close;
    overlay.onclick = function (e) { if (e.target === overlay) close(); };
    saveBtn.onclick = function () { var val = input.value.trim(); close(); onSave(val); };
    input.onkeydown = function (e) {
        e.stopPropagation();
        if (e.key === "Enter") saveBtn.click();
        if (e.key === "Escape") close();
    };
    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(saveBtn);
    box.appendChild(label);
    box.appendChild(input);
    box.appendChild(btnRow);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    input.focus();
    input.select();
}

/* Confirm dialog (Electron-compatible) */
function _showConfirm(message, onConfirm) {
    var overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;";
    var box = document.createElement("div");
    box.style.cssText = "background:#2a2a3e;border:1px solid #555;border-radius:8px;padding:20px;min-width:280px;color:#ddd;font-family:sans-serif;";
    var label = document.createElement("div");
    label.textContent = message;
    label.style.cssText = "margin-bottom:14px;font-size:13px;";
    var btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";
    var cancelBtn = document.createElement("button");
    cancelBtn.textContent = "Cancel";
    cancelBtn.style.cssText = "padding:6px 14px;background:#444;border:none;border-radius:4px;color:#ccc;cursor:pointer;font-size:12px;";
    var confirmBtn = document.createElement("button");
    confirmBtn.textContent = "Delete";
    confirmBtn.style.cssText = "padding:6px 14px;background:#dc2626;border:none;border-radius:4px;color:#fff;cursor:pointer;font-size:12px;";
    function close() { document.body.removeChild(overlay); }
    cancelBtn.onclick = close;
    overlay.onclick = function (e) { if (e.target === overlay) close(); };
    confirmBtn.onclick = function () { close(); onConfirm(); };
    overlay.addEventListener("keydown", function (e) {
        e.stopPropagation();
        if (e.key === "Escape") close();
        if (e.key === "Enter") confirmBtn.click();
    });
    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(confirmBtn);
    box.appendChild(label);
    box.appendChild(btnRow);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    confirmBtn.focus();
}

/* Folder browser modal — navigates server filesystem */
function _showFolderBrowser(currentPath, onSelect) {
    var overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;";
    var box = document.createElement("div");
    box.style.cssText = "background:#2a2a3e;border:1px solid #555;border-radius:8px;padding:20px;min-width:320px;max-width:480px;color:#ddd;font-family:sans-serif;display:flex;flex-direction:column;";
    var titleEl = document.createElement("div");
    titleEl.textContent = "Browse Folders";
    titleEl.style.cssText = "margin-bottom:8px;font-size:13px;font-weight:bold;";
    var breadcrumb = document.createElement("div");
    breadcrumb.style.cssText = "margin-bottom:8px;font-size:11px;color:#888;font-family:monospace;word-break:break-all;";
    var listEl = document.createElement("div");
    listEl.style.cssText = "overflow-y:auto;border:1px solid #444;border-radius:4px;background:#1a1a2e;max-height:240px;min-height:80px;";
    var pathInput = document.createElement("input");
    pathInput.type = "text";
    pathInput.value = currentPath || "";
    pathInput.placeholder = "Type path or browse above";
    pathInput.style.cssText = "width:100%;box-sizing:border-box;padding:6px 8px;background:#1a1a2e;border:1px solid #555;border-radius:4px;color:#eee;font-size:11px;font-family:monospace;outline:none;margin-top:8px;";
    pathInput.addEventListener("keydown", function(e) {
        e.stopPropagation();
        if (e.key === "Enter") { close(); onSelect(pathInput.value.trim()); }
        if (e.key === "Escape") close();
    });
    var btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;justify-content:flex-end;gap:8px;margin-top:12px;";
    var cancelBtn = document.createElement("button");
    cancelBtn.textContent = "Cancel";
    cancelBtn.style.cssText = "padding:6px 14px;background:#444;border:none;border-radius:4px;color:#ccc;cursor:pointer;font-size:12px;";
    var selectBtn = document.createElement("button");
    selectBtn.textContent = "Select";
    selectBtn.style.cssText = "padding:6px 14px;background:#6366f1;border:none;border-radius:4px;color:#fff;cursor:pointer;font-size:12px;";
    function close() { document.body.removeChild(overlay); }
    cancelBtn.onclick = close;
    overlay.onclick = function(e) { if (e.target === overlay) close(); };
    selectBtn.onclick = function() { close(); onSelect(pathInput.value.trim()); };

    function _makeItem(text, color, onClick, onDblClick) {
        var item = document.createElement("div");
        item.textContent = text;
        item.style.cssText = "padding:4px 8px;cursor:pointer;font-size:12px;color:" + color + ";";
        item.addEventListener("mouseenter", function() { item.style.background = "rgba(99,102,241,0.15)"; });
        item.addEventListener("mouseleave", function() { item.style.background = ""; });
        if (onClick) item.addEventListener("click", onClick);
        if (onDblClick) item.addEventListener("dblclick", onDblClick);
        return item;
    }

    function loadDir(absPath) {
        breadcrumb.textContent = absPath || "(drives)";
        pathInput.value = absPath;
        listEl.innerHTML = '<div style="padding:8px;color:#666;font-size:11px;">Loading...</div>';
        api.fetchApi("/path_generator/browse_folders?path=" + encodeURIComponent(absPath))
            .then(function(r) { return r.json(); })
            .then(function(data) {
                listEl.innerHTML = "";
                var dirs = data.dirs || [];
                var isRoots = !!data.is_roots;
                /* Output dir shortcut at drive level */
                if (isRoots && data.output_dir) {
                    listEl.appendChild(_makeItem("\u2605 Output: " + data.output_dir, "#c4b5fd",
                        function() { pathInput.value = data.output_dir; },
                        function() { loadDir(data.output_dir); }
                    ));
                    var divider = document.createElement("div");
                    divider.style.cssText = "height:0;margin:2px 8px;border-top:1px dashed #444;";
                    listEl.appendChild(divider);
                }
                /* Parent directory */
                if (absPath) {
                    listEl.appendChild(_makeItem("\u2190 ..", "#888", function() {
                        var parent = absPath.replace(/\\/g, "/").replace(/\/+$/, "");
                        var slashIdx = parent.lastIndexOf("/");
                        if (slashIdx <= 0) {
                            /* At drive root (e.g. C:/) or Unix root — go to drives list */
                            if (parent.length <= 3) { loadDir(""); return; }
                        }
                        var up = slashIdx > 0 ? parent.substring(0, slashIdx) : "";
                        /* Keep drive letter (e.g. "C:") */
                        if (up.length === 2 && up.charAt(1) === ":") up += "/";
                        loadDir(up);
                    }));
                }
                if (dirs.length === 0 && !isRoots) {
                    var emptyMsg = document.createElement("div");
                    emptyMsg.textContent = "No subdirectories";
                    emptyMsg.style.cssText = "padding:8px;color:#666;font-size:11px;";
                    listEl.appendChild(emptyMsg);
                    return;
                }
                for (var i = 0; i < dirs.length; i++) {
                    (function(dirName) {
                        var fullPath;
                        if (isRoots) {
                            fullPath = dirName + "/";
                        } else {
                            var base = absPath.replace(/\\/g, "/").replace(/\/+$/, "");
                            fullPath = base + "/" + dirName;
                        }
                        listEl.appendChild(_makeItem(
                            (isRoots ? "\uD83D\uDCBE " : "\uD83D\uDCC1 ") + dirName,
                            "#eee",
                            function() { pathInput.value = fullPath; },
                            function() { loadDir(fullPath); }
                        ));
                    })(dirs[i]);
                }
            })
            .catch(function() {
                listEl.innerHTML = '<div style="padding:8px;color:#f87171;font-size:11px;">Failed to load folders</div>';
            });
    }

    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(selectBtn);
    box.appendChild(titleEl);
    box.appendChild(breadcrumb);
    box.appendChild(listEl);
    box.appendChild(pathInput);
    box.appendChild(btnRow);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    /* Start at current path if set, otherwise show drives */
    loadDir(currentPath || "");
    pathInput.focus();
}

/* Extension registration */
app.registerExtension({
    name: "ComfyUI.PathGenerator",

    async beforeRegisterNodeDef(nodeType, nodeData, app) {
        if (nodeData.name !== "PathGeneratorNode") return;

        var origOnNodeCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            var result = origOnNodeCreated ? origOnNodeCreated.apply(this, arguments) : undefined;
            var node = this;

            node.color = NODE_COLOR;
            node.bgcolor = NODE_BG;

            /* Find widgets */
            var configWidget = null, outputFolderWidget = null;
            var delimiterWidget = null, sequenceWidget = null, fpWidget = null;
            for (var w = 0; w < node.widgets.length; w++) {
                var wg = node.widgets[w];
                if (wg.name === "config") configWidget = wg;
                else if (wg.name === "output_folder") outputFolderWidget = wg;
                else if (wg.name === "delimiter") delimiterWidget = wg;
                else if (wg.name === "sequence") sequenceWidget = wg;
                else if (wg.name === "frame_padding") fpWidget = wg;
            }
            if (!configWidget) return result;

            /* Parse initial segments */
            var segments;
            try { segments = JSON.parse(configWidget.value); }
            catch (e) {
                segments = [
                    { name: "project", type: "folder", value: "" },
                    { name: "shot", type: "folder", value: "" },
                    { name: "prefix", type: "prefix", value: "" },
                    { name: "suffix", type: "suffix", value: "" }
                ];
            }

            /* Hide all managed widgets — values still serialize to Python.
               Nodes 2.0: widget.hidden=true hides the widget via v-show.
               Classic: type="hidden" + computeSize=[0,-4] collapses the widget. */
            function _hideWidget(w) {
                if (!w) return;
                w.origType = w.type;
                w.type = "hidden";
                w.hidden = true;
                w.computeSize = function () { return [0, -4]; };
            }
            _hideWidget(configWidget);
            _hideWidget(outputFolderWidget);
            _hideWidget(delimiterWidget);
            _hideWidget(sequenceWidget);
            _hideWidget(fpWidget);
            configWidget.serializeValue = function () { return JSON.stringify(segments); };

            /* Remove static input slots — prevents Nodes 2.0 from showing
               connection circles and tooltips for hidden widgets */
            function _removeStaticSlots() {
                if (!node.inputs) return;
                for (var k = node.inputs.length - 1; k >= 0; k--) {
                    if (STATIC_INPUTS.indexOf(node.inputs[k].name) !== -1) {
                        node.removeInput(k);
                    }
                }
            }
            _removeStaticSlots();

            /* Build effective segments for preview (read connected value or show {name} fallback) */
            function getEffectiveSegments() {
                var eff = [];
                for (var i = 0; i < segments.length; i++) {
                    var s = segments[i];
                    var val = s.value;
                    if (_isConnected(node, s.name)) {
                        var cv = _getConnectedValue(node, s.name);
                        val = cv != null ? cv : "";
                    }
                    eff.push({ type: s.type, value: val, linked: s.linked, name: s.name });
                }
                return eff;
            }

            /* Preview and sync */
            var previewEl = null;
            function getPreviewText() {
                var of = outputFolderWidget ? outputFolderWidget.value : "";
                var dl = delimiterWidget ? delimiterWidget.value : "_";
                var sq = sequenceWidget ? sequenceWidget.value : false;
                var ex = fpWidget ? fpWidget.value : false;
                return buildPath(of, getEffectiveSegments(), dl, sq, ex) || "(empty)";
            }
            function updatePreview() { if (previewEl) previewEl.textContent = getPreviewText(); }
            function syncConfig() { configWidget.value = JSON.stringify(segments); updatePreview(); }
            function syncAndResize() {
                syncConfig();
                _syncInputSlots(node, segments);
                var sz = node.computeSize();
                node.setSize([node.size[0], sz[1]]);
                node.setDirtyCanvas(true, true);
            }

            /* DOM container */
            var container = document.createElement("div");
            container.style.cssText = "padding:2px 0;user-select:none;";

            /* Height constants */
            var ROW_H = 26, LINK_H = 14, EXTRA_H = 132;
            function calculateHeight() {
                var linkCount = segments.length > 1 ? segments.length - 1 : 0;
                return (segments.length * ROW_H) + (linkCount * LINK_H) + EXTRA_H;
            }

            /* Drag-and-drop state */
            var dragFromIdx = -1, _dropTarget = null;
            function clearDrop() {
                if (_dropTarget) {
                    _dropTarget.style.borderTop = "";
                    _dropTarget.style.borderBottom = "";
                    _dropTarget.style.background = "";
                    _dropTarget = null;
                }
            }

            /* Build DOM */
            function rebuild() {
                container.innerHTML = "";
                dragFromIdx = -1;

                /* Output folder row */
                var ofRow = document.createElement("div");
                ofRow.style.cssText = "display:flex;align-items:center;gap:4px;padding:0 2px;height:26px;";
                var ofIcon = document.createElement("span");
                ofIcon.textContent = "\uD83D\uDCC1";
                ofIcon.style.cssText = "font-size:13px;flex-shrink:0;width:20px;text-align:center;";
                var ofLabel = document.createElement("span");
                ofLabel.textContent = "output";
                ofLabel.style.cssText = "color:#aaa;font-size:11px;font-family:sans-serif;min-width:40px;flex-shrink:0;white-space:nowrap;";
                var ofInput = document.createElement("input");
                ofInput.type = "text";
                ofInput.value = outputFolderWidget ? outputFolderWidget.value : "";
                ofInput.placeholder = "(ComfyUI output dir)";
                ofInput.style.cssText = "flex:1;min-width:0;height:20px;padding:0 6px;background:#1a1a2e;border:1px solid #444;border-radius:3px;color:#eee;font-size:11px;font-family:monospace;outline:none;box-sizing:border-box;user-select:text;";
                ofInput.addEventListener("input", function() {
                    if (outputFolderWidget) outputFolderWidget.value = ofInput.value;
                    updatePreview();
                });
                ofInput.addEventListener("focus", function() { ofInput.style.borderColor = "#6366f1"; });
                ofInput.addEventListener("blur", function() { ofInput.style.borderColor = "#444"; });
                ofInput.addEventListener("keydown", function(e) { e.stopPropagation(); });
                var browseBtn = document.createElement("button");
                browseBtn.textContent = "Browse";
                browseBtn.style.cssText = "padding:2px 8px;background:#352154;border:1px solid #4a2d7a;border-radius:3px;color:#c4b5fd;font-size:10px;font-family:sans-serif;cursor:pointer;flex-shrink:0;height:20px;";
                browseBtn.addEventListener("click", function(e) {
                    e.stopPropagation();
                    _showFolderBrowser(ofInput.value, function(selected) {
                        ofInput.value = selected;
                        if (outputFolderWidget) outputFolderWidget.value = selected;
                        updatePreview();
                    });
                });
                browseBtn.addEventListener("mouseenter", function() { browseBtn.style.background = "#4a2d7a"; });
                browseBtn.addEventListener("mouseleave", function() { browseBtn.style.background = "#352154"; });
                ofRow.appendChild(ofIcon);
                ofRow.appendChild(ofLabel);
                ofRow.appendChild(ofInput);
                ofRow.appendChild(browseBtn);
                container.appendChild(ofRow);
                var sep1 = document.createElement("div");
                sep1.style.cssText = "height:0;margin:3px 16px;border-top:1px dashed #333;";
                container.appendChild(sep1);

                for (var i = 0; i < segments.length; i++) {
                    (function(idx) {
                        var seg = segments[idx];
                        var connected = _isConnected(node, seg.name);

                        /* Link toggle between rows */
                        if (idx > 0) {
                            var linkRow = document.createElement("div");
                            var isLinked = !!seg.linked;
                            linkRow.style.cssText = "height:14px;display:flex;align-items:center;padding:0 16px;cursor:pointer;user-select:none;";
                            if (isLinked) {
                                linkRow.innerHTML = '<div style="flex:1;height:0;border-top:1px solid #6366f1;"></div><span style="color:#6366f1;font-size:8px;padding:0 6px;font-family:sans-serif;letter-spacing:1px;">LINKED</span><div style="flex:1;height:0;border-top:1px solid #6366f1;"></div>';
                            } else {
                                linkRow.innerHTML = '<div style="flex:1;height:0;border-top:1px dashed #333;"></div>';
                            }
                            linkRow.title = isLinked ? "Click to unlink" : "Click to link with segment above";
                            linkRow.addEventListener("click", function(e) {
                                e.stopPropagation();
                                seg.linked = !seg.linked;
                                syncConfig();
                                rebuild();
                            });
                            /* Link row as drop target */
                            linkRow.addEventListener("dragover", function(e) {
                                e.preventDefault(); e.stopPropagation();
                                e.dataTransfer.dropEffect = "move";
                                clearDrop(); _dropTarget = linkRow;
                                linkRow.style.background = "rgba(99,102,241,0.2)";
                            });
                            linkRow.addEventListener("drop", function(e) {
                                e.preventDefault(); e.stopPropagation(); clearDrop();
                                if (dragFromIdx < 0) return;
                                var toIdx = idx;
                                if (dragFromIdx === toIdx || dragFromIdx === toIdx - 1) return;
                                var moved = segments.splice(dragFromIdx, 1)[0];
                                if (dragFromIdx < toIdx) toIdx--;
                                segments.splice(toIdx, 0, moved);
                                syncAndResize(); rebuild();
                            });
                            container.appendChild(linkRow);
                        }

                        /* Segment row */
                        var row = document.createElement("div");
                        row.style.cssText = "display:flex;align-items:center;gap:4px;padding:0 2px;height:26px;";

                        /* Drag handle */
                        var handle = document.createElement("span");
                        handle.textContent = "\u22EE";
                        handle.draggable = true;
                        handle.title = "Drag to reorder";
                        handle.style.cssText = "cursor:grab;color:#555;font-size:14px;width:10px;text-align:center;flex-shrink:0;user-select:none;";
                        handle.addEventListener("dragstart", function(e) {
                            e.stopPropagation();
                            dragFromIdx = idx;
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", idx.toString());
                            setTimeout(function() { row.style.opacity = "0.4"; }, 0);
                        });
                        handle.addEventListener("dragend", function() {
                            row.style.opacity = ""; dragFromIdx = -1; clearDrop();
                        });

                        /* Type badge */
                        var badge = document.createElement("span");
                        badge.textContent = TYPE_LABELS[seg.type] || "?";
                        badge.title = seg.type.charAt(0).toUpperCase() + seg.type.slice(1) + " \u2014 click to cycle";
                        badge.style.cssText = "display:inline-flex;align-items:center;justify-content:center;min-width:20px;width:20px;height:18px;border-radius:3px;color:#fff;font-size:10px;font-weight:bold;font-family:sans-serif;cursor:pointer;flex-shrink:0;background:" + (TYPE_COLORS[seg.type] || "#666") + ";";
                        badge.addEventListener("click", function(e) {
                            e.stopPropagation();
                            var ti = SEGMENT_TYPES.indexOf(seg.type);
                            seg.type = SEGMENT_TYPES[(ti + 1) % SEGMENT_TYPES.length];
                            badge.textContent = TYPE_LABELS[seg.type];
                            badge.style.background = TYPE_COLORS[seg.type] || "#666";
                            badge.title = seg.type.charAt(0).toUpperCase() + seg.type.slice(1) + " \u2014 click to cycle";
                            syncConfig();
                        });

                        /* Name label — double-click for inline rename */
                        var nameEl = document.createElement("span");
                        nameEl.textContent = seg.name;
                        nameEl.title = "Double-click to rename";
                        nameEl.style.cssText = "color:#aaa;font-size:11px;font-family:sans-serif;cursor:pointer;min-width:40px;flex-shrink:0;white-space:nowrap;";
                        nameEl.addEventListener("dblclick", function(e) {
                            e.stopPropagation();
                            var oldName = seg.name;
                            var inp = document.createElement("input");
                            inp.type = "text";
                            inp.value = oldName;
                            inp.style.cssText = "width:100%;min-width:40px;height:18px;padding:0 4px;background:#1a1a2e;border:1px solid #6366f1;border-radius:3px;color:#eee;font-size:11px;font-family:sans-serif;outline:none;box-sizing:border-box;user-select:text;";
                            nameEl.textContent = "";
                            nameEl.appendChild(inp);
                            inp.focus();
                            inp.select();
                            function commit() {
                                var v = inp.value.trim();
                                if (v && v !== oldName) {
                                    _renameInputSlot(node, oldName, v);
                                    seg.name = v;
                                    valInput.placeholder = v;
                                    syncConfig();
                                }
                                nameEl.textContent = seg.name;
                            }
                            inp.addEventListener("blur", commit);
                            inp.addEventListener("keydown", function(ke) {
                                ke.stopPropagation();
                                if (ke.key === "Enter") { inp.removeEventListener("blur", commit); commit(); }
                                if (ke.key === "Escape") { inp.removeEventListener("blur", commit); nameEl.textContent = oldName; }
                            });
                        });

                        /* Value input */
                        var valInput = document.createElement("input");
                        valInput.type = "text";
                        valInput.value = seg.value;
                        valInput.placeholder = connected ? "\u2190 connected" : seg.name;
                        valInput.disabled = connected;
                        valInput.style.cssText = "flex:1;min-width:0;height:20px;padding:0 6px;background:#1a1a2e;border:1px solid #444;border-radius:3px;color:#eee;font-size:11px;font-family:monospace;outline:none;box-sizing:border-box;user-select:text;" + (connected ? "opacity:0.45;pointer-events:none;" : "");
                        valInput.addEventListener("input", function() { seg.value = valInput.value; syncConfig(); });
                        valInput.addEventListener("focus", function() { valInput.style.borderColor = "#6366f1"; });
                        valInput.addEventListener("blur", function() { valInput.style.borderColor = "#444"; });
                        valInput.addEventListener("keydown", function(e) { e.stopPropagation(); });

                        /* Remove button with inline confirm */
                        var rmBtn = document.createElement("span");
                        rmBtn.textContent = "\u00D7";
                        rmBtn.title = "Remove segment";
                        rmBtn.style.cssText = "font-size:15px;min-width:16px;width:16px;text-align:center;flex-shrink:0;font-family:sans-serif;line-height:1;";
                        if (segments.length > 1) {
                            rmBtn.style.color = "#666"; rmBtn.style.cursor = "pointer";
                            rmBtn.addEventListener("click", function(e) {
                                e.stopPropagation();
                                rmBtn.style.display = "none";
                                var confirm = document.createElement("span");
                                confirm.style.cssText = "display:inline-flex;align-items:center;gap:3px;flex-shrink:0;";
                                var yesBtn = document.createElement("button");
                                yesBtn.textContent = "Yes";
                                yesBtn.style.cssText = "padding:1px 6px;background:#b91c1c;color:#fff;border:none;border-radius:3px;cursor:pointer;font-size:10px;font-family:sans-serif;";
                                yesBtn.onclick = function(ev) {
                                    ev.stopPropagation();
                                    segments.splice(idx, 1); syncAndResize(); rebuild();
                                };
                                var noBtn = document.createElement("button");
                                noBtn.textContent = "No";
                                noBtn.style.cssText = "padding:1px 6px;background:#334155;color:#94a3b8;border:none;border-radius:3px;cursor:pointer;font-size:10px;font-family:sans-serif;";
                                noBtn.onclick = function(ev) {
                                    ev.stopPropagation();
                                    rmBtn.style.display = "";
                                    confirm.parentNode.removeChild(confirm);
                                };
                                confirm.appendChild(yesBtn);
                                confirm.appendChild(noBtn);
                                rmBtn.parentNode.insertBefore(confirm, rmBtn.nextSibling);
                            });
                            rmBtn.addEventListener("mouseenter", function() { rmBtn.style.color = "#f87171"; });
                            rmBtn.addEventListener("mouseleave", function() { rmBtn.style.color = "#666"; });
                        } else { rmBtn.style.color = "#333"; rmBtn.style.cursor = "default"; }

                        /* Row as drop target */
                        row.addEventListener("dragover", function(e) {
                            e.preventDefault(); e.stopPropagation();
                            e.dataTransfer.dropEffect = "move";
                            if (_dropTarget !== row) clearDrop();
                            _dropTarget = row;
                            var rect = row.getBoundingClientRect();
                            var mid = rect.top + rect.height / 2;
                            if (e.clientY < mid) { row.style.borderTop = "2px solid #6366f1"; row.style.borderBottom = ""; }
                            else { row.style.borderTop = ""; row.style.borderBottom = "2px solid #6366f1"; }
                        });
                        row.addEventListener("drop", function(e) {
                            e.preventDefault(); e.stopPropagation(); clearDrop();
                            if (dragFromIdx < 0) return;
                            var rect = row.getBoundingClientRect();
                            var mid = rect.top + rect.height / 2;
                            var toIdx = e.clientY < mid ? idx : idx + 1;
                            if (dragFromIdx === toIdx || dragFromIdx + 1 === toIdx) return;
                            var moved = segments.splice(dragFromIdx, 1)[0];
                            if (dragFromIdx < toIdx) toIdx--;
                            segments.splice(toIdx, 0, moved);
                            syncAndResize(); rebuild();
                        });

                        row.appendChild(handle);
                        row.appendChild(badge);
                        row.appendChild(nameEl);
                        row.appendChild(valInput);
                        row.appendChild(rmBtn);
                        container.appendChild(row);
                    })(i);
                }

                /* Add Segment button */
                var addRow = document.createElement("div");
                addRow.style.cssText = "text-align:center;padding:4px 0;";
                var addBtn = document.createElement("button");
                addBtn.textContent = "+ Add Segment";
                addBtn.style.cssText = "padding:4px 16px;background:#352154;border:1px solid #4a2d7a;border-radius:4px;color:#c4b5fd;font-size:11px;font-family:sans-serif;cursor:pointer;";
                addBtn.addEventListener("click", function(e) {
                    e.stopPropagation();
                    segments.push({ name: "input_" + segments.length, type: "folder", value: "" });
                    syncAndResize();
                    rebuild();
                });
                addBtn.addEventListener("mouseenter", function() { addBtn.style.background = "#4a2d7a"; });
                addBtn.addEventListener("mouseleave", function() { addBtn.style.background = "#352154"; });
                addRow.appendChild(addBtn);
                container.appendChild(addRow);

                /* Settings separator */
                var sep2 = document.createElement("div");
                sep2.style.cssText = "height:0;margin:3px 16px;border-top:1px dashed #333;";
                container.appendChild(sep2);

                /* Settings row: delimiter, sequence, frame_padding */
                var settingsRow = document.createElement("div");
                settingsRow.style.cssText = "display:flex;align-items:center;gap:8px;padding:0 2px;min-height:26px;flex-wrap:wrap;";

                var dlGroup = document.createElement("span");
                dlGroup.style.cssText = "display:inline-flex;align-items:center;gap:4px;";
                var dlLabel = document.createElement("span");
                dlLabel.textContent = "delimiter";
                dlLabel.style.cssText = "color:#aaa;font-size:11px;font-family:sans-serif;";
                var dlInput = document.createElement("input");
                dlInput.type = "text";
                dlInput.value = delimiterWidget ? delimiterWidget.value : "_";
                dlInput.style.cssText = "width:28px;height:20px;padding:0 4px;background:#1a1a2e;border:1px solid #444;border-radius:3px;color:#eee;font-size:11px;font-family:monospace;outline:none;box-sizing:border-box;text-align:center;user-select:text;";
                dlInput.addEventListener("input", function() {
                    if (delimiterWidget) delimiterWidget.value = dlInput.value;
                    updatePreview();
                });
                dlInput.addEventListener("focus", function() { dlInput.style.borderColor = "#6366f1"; });
                dlInput.addEventListener("blur", function() { dlInput.style.borderColor = "#444"; });
                dlInput.addEventListener("keydown", function(e) { e.stopPropagation(); });
                dlGroup.appendChild(dlLabel);
                dlGroup.appendChild(dlInput);

                var sqGroup = document.createElement("label");
                sqGroup.style.cssText = "display:inline-flex;align-items:center;gap:4px;cursor:pointer;";
                var sqCheck = document.createElement("input");
                sqCheck.type = "checkbox";
                sqCheck.checked = sequenceWidget ? sequenceWidget.value : false;
                sqCheck.style.cssText = "accent-color:#6366f1;cursor:pointer;";
                sqCheck.addEventListener("change", function() {
                    if (sequenceWidget) sequenceWidget.value = sqCheck.checked;
                    updatePreview();
                });
                var sqLabel = document.createElement("span");
                sqLabel.textContent = "sequence";
                sqLabel.style.cssText = "color:#aaa;font-size:11px;font-family:sans-serif;";
                sqGroup.appendChild(sqCheck);
                sqGroup.appendChild(sqLabel);

                var fpGroup = document.createElement("label");
                fpGroup.style.cssText = "display:inline-flex;align-items:center;gap:4px;cursor:pointer;";
                var fpCheck = document.createElement("input");
                fpCheck.type = "checkbox";
                fpCheck.checked = fpWidget ? fpWidget.value : false;
                fpCheck.style.cssText = "accent-color:#6366f1;cursor:pointer;";
                fpCheck.addEventListener("change", function() {
                    if (fpWidget) fpWidget.value = fpCheck.checked;
                    updatePreview();
                });
                var fpLabel = document.createElement("span");
                fpLabel.textContent = "frame pad";
                fpLabel.style.cssText = "color:#aaa;font-size:11px;font-family:sans-serif;";
                fpGroup.appendChild(fpCheck);
                fpGroup.appendChild(fpLabel);

                settingsRow.appendChild(dlGroup);
                settingsRow.appendChild(sqGroup);
                settingsRow.appendChild(fpGroup);
                container.appendChild(settingsRow);

                /* Path preview */
                previewEl = document.createElement("div");
                previewEl.style.cssText = "margin:4px 2px 0;padding:5px 8px;background:#0f0a1a;border:1px solid #4a2d7a;border-radius:4px;color:#c4b5fd;font-size:10px;font-family:monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
                previewEl.textContent = getPreviewText();
                container.appendChild(previewEl);
            }

            rebuild();
            _syncInputSlots(node, segments);

            /* Add DOM widget */
            var segWidget = node.addDOMWidget("segment_editor", "custom", container, {
                serialize: false,
                getMinHeight: function() { return calculateHeight(); },
                getMaxHeight: function() { return calculateHeight(); }
            });

            /* Expose for context menu and configure */
            node._pgSegments = segments;
            node._pgSyncConfig = syncConfig;
            node._pgRebuild = rebuild;
            node._pgSyncAndResize = syncAndResize;

            /* Rebuild on connection changes */
            var origConnChange = node.onConnectionsChange;
            node.onConnectionsChange = function () {
                if (origConnChange) origConnChange.apply(this, arguments);
                rebuild();
                updatePreview();
            };

            /* Throttled preview refresh to catch source node value changes */
            var _lastPreviewText = "";
            var _lastPreviewTime = 0;
            var origDrawFg = node.onDrawForeground;
            node.onDrawForeground = function (ctx) {
                if (origDrawFg) origDrawFg.apply(this, arguments);
                var now = Date.now();
                if (now - _lastPreviewTime < 300) return;
                _lastPreviewTime = now;
                var txt = getPreviewText();
                if (txt !== _lastPreviewText) {
                    _lastPreviewText = txt;
                    if (previewEl) previewEl.textContent = txt;
                }
            };

            /* Restore segments when workflow is loaded */
            var origConfigure = node.onConfigure;
            node.onConfigure = function (data) {
                if (origConfigure) origConfigure.apply(this, arguments);
                try {
                    var restored = JSON.parse(configWidget.value);
                    segments.length = 0;
                    for (var j = 0; j < restored.length; j++) segments.push(restored[j]);
                    _syncInputSlots(node, segments);
                    _removeStaticSlots();
                    rebuild();
                } catch (e) {}
            };

            return result;
        };

        /* Context menu for segment management */
        var origGetExtra = nodeType.prototype.getExtraMenuOptions;
        nodeType.prototype.getExtraMenuOptions = function (_, options) {
            if (origGetExtra) origGetExtra.apply(this, arguments);
            var node = this;
            var segments = node._pgSegments;
            var syncConfig = node._pgSyncConfig;
            var rebuild = node._pgRebuild;
            var syncAndResize = node._pgSyncAndResize;
            if (!segments || !syncConfig) return;

            var items = [];
            for (var i = 0; i < segments.length; i++) {
                (function (idx) {
                    var subOpts = [
                        { content: "Rename", callback: function () {
                            var oldName = segments[idx].name;
                            _showDialog("Rename:", oldName, "", "Rename", function (v) {
                                if (v && v !== oldName) {
                                    _renameInputSlot(node, oldName, v);
                                    segments[idx].name = v;
                                    if (syncConfig) syncConfig();
                                    if (rebuild) rebuild();
                                }
                            });
                        }},
                        { content: "Change Type (" + TYPE_LABELS[segments[idx].type] + ")", callback: function () {
                            var s = segments[idx];
                            var t = SEGMENT_TYPES.indexOf(s.type);
                            s.type = SEGMENT_TYPES[(t + 1) % SEGMENT_TYPES.length];
                            syncConfig();
                            if (rebuild) rebuild();
                        }},
                        { content: segments[idx].linked ? "Unlink" : "Link to Above", disabled: idx === 0, callback: function () {
                            segments[idx].linked = !segments[idx].linked;
                            syncConfig();
                            if (rebuild) rebuild();
                        }},
                        { content: "Move Up", disabled: idx === 0, callback: function () {
                            var tmp = segments[idx]; segments[idx] = segments[idx - 1]; segments[idx - 1] = tmp;
                            if (syncAndResize) syncAndResize();
                            if (rebuild) rebuild();
                        }},
                        { content: "Move Down", disabled: idx === segments.length - 1, callback: function () {
                            var tmp = segments[idx]; segments[idx] = segments[idx + 1]; segments[idx + 1] = tmp;
                            if (syncAndResize) syncAndResize();
                            if (rebuild) rebuild();
                        }},
                        null,
                        { content: "Remove", disabled: segments.length <= 1, callback: function () {
                            _showConfirm('Remove segment "' + segments[idx].name + '"?', function() {
                                segments.splice(idx, 1);
                                if (syncAndResize) syncAndResize();
                                if (rebuild) rebuild();
                            });
                        }}
                    ];
                    items.push({
                        content: segments[idx].name + " [" + TYPE_LABELS[segments[idx].type] + "]",
                        has_submenu: true,
                        submenu: { options: subOpts }
                    });
                })(i);
            }
            options.push(null);
            options.push({ content: "Segments", has_submenu: true, submenu: { options: items } });
        };
    }
});
