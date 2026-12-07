"""Writes nested-reject.docx (README.md): python3 make_nested_reject.py nested-reject.docx"""
import zipfile,sys
W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
A='w:author="Asha Rao" w:date="2026-12-05T00:00:00Z"'; B='w:author="Bina Shah" w:date="2026-12-05T00:00:00Z"'
body=(f'<w:p><w:r><w:t xml:space="preserve">The fee is </w:t></w:r><w:ins w:id="1" {A}><w:r><w:t xml:space="preserve">payable </w:t></w:r></w:ins>'
      f'<w:ins w:id="2" {A}><w:del w:id="3" {B}><w:r><w:delText>monthly</w:delText></w:r></w:del></w:ins><w:r><w:t>.</w:t></w:r></w:p>')
doc=f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {W}><w:body>{body}</w:body></w:document>'
ct='<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
rels='<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
z=zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED)
for n,d in [("[Content_Types].xml",ct),("_rels/.rels",rels),("word/document.xml",doc)]:
    i=zipfile.ZipInfo(n,(2026,12,5,0,0,0)); i.compress_type=zipfile.ZIP_DEFLATED; z.writestr(i,d)
z.close()
