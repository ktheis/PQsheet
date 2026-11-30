#!/usr/bin/env python3
"""
build_standalone.py - PQsheet Standalone Single-File HTML Generator

Bundles index.html and all dependencies (CSS, JS, KaTeX, WOFF2 fonts, SVG icons)
into a single, 100% self-contained pqsheet.html file suitable for offline use
without web servers or internet access.
"""

import os
import re
import base64

WORKSPACE_DIR = os.path.dirname(os.path.abspath(__file__))


def get_base64_data_uri(file_path, mime_type):
    with open(file_path, "rb") as f:
        data = f.read()
    b64 = base64.b64encode(data).decode("ascii")
    return f"data:{mime_type};base64,{b64}"


def get_file_content(file_path):
    with open(file_path, "r", encoding="utf-8") as f:
        return f.read()


def build_standalone(output_filename="pqsheet.html", source_dir=WORKSPACE_DIR):
    print(f"Building standalone HTML file '{output_filename}' from {source_dir}...")

    index_path = os.path.join(source_dir, "index.html")
    html = get_file_content(index_path)

    icon_svg_uri = get_base64_data_uri(os.path.join(source_dir, "assets", "icon.svg"), "image/svg+xml")
    favicon_ico_uri = get_base64_data_uri(os.path.join(source_dir, "assets", "favicon.ico"), "image/x-icon")

    html = re.sub(
        r'<link\s+rel="icon"\s+type="image/svg\+xml"\s+href="assets/icon\.svg">',
        lambda m: f'<link rel="icon" type="image/svg+xml" href="{icon_svg_uri}">',
        html,
    )
    html = re.sub(
        r'<link\s+rel="(?:alternate|shortcut) icon"(?:\s+type="image/x-icon")?\s+href="assets/favicon\.ico">',
        lambda m: f'<link rel="shortcut icon" type="image/x-icon" href="{favicon_ico_uri}">',
        html,
    )

    katex_css = get_file_content(os.path.join(source_dir, "assets", "katex", "katex.min.css"))
    font_dir = os.path.join(source_dir, "assets", "katex", "fonts")
    fonts_embedded = 0
    for font_file in os.listdir(font_dir):
        if font_file.endswith(".woff2"):
            font_name = font_file[:-6]
            font_uri = get_base64_data_uri(os.path.join(font_dir, font_file), "font/woff2")
            target_pattern = (
                f'url(fonts/{font_name}.woff2) format("woff2"),'
                f'url(fonts/{font_name}.woff) format("woff"),'
                f'url(fonts/{font_name}.ttf) format("truetype")'
            )
            replacement = f'url("{font_uri}") format("woff2")'
            if target_pattern in katex_css:
                katex_css = katex_css.replace(target_pattern, replacement)
                fonts_embedded += 1

    print(f"Embedded {fonts_embedded} KaTeX WOFF2 fonts into CSS.")

    style_css = get_file_content(os.path.join(source_dir, "css", "style.css"))
    combined_styles = (
        "<style>\n"
        "/* --- KaTeX Styles with Embedded WOFF2 Fonts --- */\n"
        f"{katex_css}\n\n"
        "/* --- PQsheet Application Styles --- */\n"
        f"{style_css}\n"
        "</style>"
    )

    html = re.sub(
        r'\s*<link\s+rel="stylesheet"\s+href="assets/katex/katex\.min\.css">\s*<link\s+rel="stylesheet"\s+href="css/style\.css">',
        lambda m: f"\n    {combined_styles}",
        html,
    )

    js_files = [
        os.path.join("assets", "katex", "katex.min.js"),
        os.path.join("assets", "katex", "mhchem.min.js"),
        os.path.join("assets", "katex", "auto-render.min.js"),
        os.path.join("js", "fraction.js"),
        os.path.join("js", "quantities.js"),
        os.path.join("js", "chemistry.js"),
        os.path.join("js", "parser.js"),
        os.path.join("js", "comments.js"),
        os.path.join("js", "calculator.js"),
        os.path.join("js", "spreadsheet.js"),
        os.path.join("js", "manual.js"),
        os.path.join("js", "app.js"),
    ]

    combined_js = []
    for rel_path in js_files:
        content = get_file_content(os.path.join(source_dir, rel_path))
        combined_js.append(f"/* ===== {rel_path.replace(chr(92), '/')} ===== */\n{content}\n")
        print(f"Bundled {rel_path} ({len(content)} bytes)")

    all_scripts_tag = "<script>\n" + "\n".join(combined_js) + "\n</script>"
    script_regex = re.compile(
        r'\s*<script\s+src="assets/katex/katex\.min\.js"></script>.*?</script>\s*</body>',
        re.DOTALL,
    )
    html = script_regex.sub(lambda m: f"\n    {all_scripts_tag}\n</body>", html)

    out_path = os.path.join(source_dir, output_filename)
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(html)

    file_size_kb = os.path.getsize(out_path) / 1024
    print(f"SUCCESS: Standalone file created at: {out_path} ({file_size_kb:.1f} KB)")
    return out_path


if __name__ == "__main__":
    build_standalone()
