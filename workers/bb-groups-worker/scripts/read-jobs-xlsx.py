"""Read the single-sheet BBC+ export without executing workbook content."""
import json
import re
import sys
from zipfile import ZipFile
from xml.etree import ElementTree as ET

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
HEADERS = ["Grupo", "Prazo", "Vagas", "Seg.", "Bem", "Bem Ref.", "Tx. Adm.",
           "Fd. Res.", "Seguro", "Crédito", "Parcela", "Assembleia",
           "Vencimento", "Mín. Cont.", "P. Futura"]

def read_export(path):
    with ZipFile(path) as z:
        if sum(i.file_size for i in z.infolist()) > 32_000_000:
            raise ValueError("Arquivo Excel excede o limite de segurança")
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            shared = ["".join(t.text or "" for t in si.iter(NS+"t"))
                      for si in ET.fromstring(z.read("xl/sharedStrings.xml"))]
        sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        rows = []
        for row in sheet.iter(NS+"row"):
            cells = [None] * 15
            for cell in row.findall(NS+"c"):
                m = re.fullmatch(r"([A-Z]+)\d+", cell.get("r", ""))
                if not m:
                    raise ValueError("Referência de célula inválida")
                col = m.group(1)
                if len(col) != 1 or not "A" <= col <= "O":
                    if cell.find(NS+"v") is not None or cell.find(NS+"is") is not None:
                        raise ValueError("Coluna inesperada na exportação")
                    continue
                if cell.find(NS+"f") is not None:
                    raise ValueError("Fórmula inesperada na exportação")
                kind = cell.get("t", "n")
                v = cell.findtext(NS+"v")
                if kind == "inlineStr":
                    val = "".join(t.text or "" for t in cell.iter(NS+"t"))
                elif kind == "s":
                    val = shared[int(v)]
                elif kind == "n":
                    val = float(v) if v is not None else None
                elif kind in ("str", "d"):
                    val = v
                else:
                    raise ValueError("Tipo de célula inesperado: " + kind)
                cells[ord(col)-65] = val
            if any(v is not None and v != "" for v in cells):
                rows.append(cells)
        if not rows or rows[0] != HEADERS:
            raise ValueError("Cabeçalho BBC+ incompatível")
        return rows[1:]

if __name__ == "__main__":
    print(json.dumps(read_export(sys.argv[1]), ensure_ascii=False, allow_nan=False))
