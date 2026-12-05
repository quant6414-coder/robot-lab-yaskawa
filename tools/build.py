#!/usr/bin/env python3
"""Gộp index.html + src/*.js thành MỘT tệp dist/robot-lab-v2.html chạy offline.

Cách làm: mỗi module ES được bọc trong một hàm; `import {a, b as c} from './x.js'`
đổi thành `const {a, b: c} = __m['x']`, `export ...` đổi thành giá trị trả về của hàm.
Nhờ đó các module trùng tên hàm (ví dụ add trong math và i18n) không đè lên nhau.
Chạy:  python tools/build.py        (không cần cài thêm gì)
"""
import re, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'src'
out = root / 'dist' / 'robot-lab-v2.html'

imp_re = re.compile(r"^import\s+\{([^}]*)\}\s+from\s+'\./([\w]+)\.js';?\s*$", re.M)
exp_decl = re.compile(r"^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+(\w+)", re.M)
exp_list = re.compile(r"^export\s+\{([^}]*)\};?\s*$", re.M)


def parse(name):
    text = (src / f'{name}.js').read_text(encoding='utf-8')
    deps = [m.group(2) for m in imp_re.finditer(text)]
    return text, deps


order, seen = [], set()


def visit(n):
    if n in seen:
        return
    seen.add(n)
    for d in parse(n)[1]:
        visit(d)
    order.append(n)


visit('main')

parts = []
for n in order:
    text, _ = parse(n)
    names = exp_decl.findall(text)
    for m in exp_list.finditer(text):
        names += [x.strip().split(' as ')[-1] for x in m.group(1).split(',') if x.strip()]
    text = exp_list.sub('', text)
    text = re.sub(r"^export\s+", '', text, flags=re.M)

    def imp(m):
        items = []
        for it in m.group(1).split(','):
            it = it.strip()
            if not it:
                continue
            items.append(re.sub(r"\s+as\s+", ': ', it))
        return f"const {{{', '.join(items)}}} = __m['{m.group(2)}'];"

    text = imp_re.sub(imp, text)
    ret = '' if n == 'main' else f"\nreturn {{{', '.join(sorted(set(names)))}}};"
    parts.append(f"// ===== module: {n} =====\n__m['{n}'] = (function(){{\n{text}{ret}\n}})();" if n != 'main' else f"// ===== module: main =====\n(function(){{\n{text}\n}})();")

js = "const __m = {};\n" + "\n\n".join(parts)
html = (root / 'index.html').read_text(encoding='utf-8')
tag = '<script type="module" src="./src/main.js"></script>'
if tag not in html:
    sys.exit('Không thấy thẻ script trong index.html')
html = html.replace(tag, '<script>\n' + js.replace('</script>', '<\\/script>') + '\n</script>')
out.parent.mkdir(exist_ok=True)
out.write_text(html, encoding='utf-8')
print(f'Đã tạo {out} ({out.stat().st_size // 1024} KB), {len(order)} module')
