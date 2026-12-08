import os
import re
import glob

os.chdir(os.path.dirname(os.path.abspath(__file__)))
files = glob.glob('app/**/*.py', recursive=True)
strings = set()

# Pattern to match text="...", text='...' and values=["...", "..."]
# Also text_color is excluded because it's not text
pattern_text = re.compile(r'text\s*=\s*(["\'])(.*?)\1')
pattern_values = re.compile(r'values\s*=\s*\[(.*?)\]')

for f in files:
    with open(f, 'r', encoding='utf-8') as file:
        content = file.read()
        for match in pattern_text.findall(content):
            strings.add(match[1])
        for match in pattern_values.findall(content):
            # Parse inner strings
            inner = re.findall(r'(["\'])(.*?)\1', match)
            for m in inner:
                strings.add(m[1])

with open('app/i18n.py', 'w', encoding='utf-8') as f:
    f.write('TRANSLATIONS_EN = {\n')
    for s in sorted(strings):
        if s and not s.isascii(): # Only include strings with russian characters
            f.write(f'    "{s}": "{s}",\n')
    f.write('}\n\n')
    f.write('def tr(text, lang="ru"):\n')
    f.write('    if lang == "ru":\n')
    f.write('        return text\n')
    f.write('    return TRANSLATIONS_EN.get(text, text)\n')

print("Generated app/i18n.py")
