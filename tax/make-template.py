"""엑셀 양식을 만든다: python3 tax/make-template.py (openpyxl 필요). 앱은 template.json을 읽는다."""
import base64, io, json, pathlib, subprocess
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

here = pathlib.Path(__file__).parent
lists = json.loads(subprocess.check_output(['node', '-e', "const T=require('./logic.js');console.log(JSON.stringify([T.CATS,T.EVS,T.INCS]))"], cwd=here))
cats, evs, incs = [[t for k, t in l if k != 'todo'] for l in lists]
wb = Workbook()
guide = wb.active
guide.title = '안내'
for row in [
    ['수입·비용 양식 쓰는 법'],
    ['1. ‘수입’ 시트와 ‘비용’ 시트에 한 줄에 한 건씩 적습니다. 제목 줄은 지우지 마세요.'],
    ['2. 꼭 적을 것은 날짜와 금액입니다. 금액은 부가세를 포함한 총액입니다.'],
    ['3. 종류, 항목, 증빙은 칸을 누르면 고를 수 있습니다. 비워 두면 앱에서 고릅니다.'],
    ['4. 부가세 칸은 영수증 금액이 다를 때만 적습니다. 비워 두면 총액에서 계산하고, 부가세가 없는 거래는 0을 적습니다.'],
    ['5. 부가세 공제를 받지 않을 비용만 ‘부가세 공제’ 칸에 X를 고릅니다.'],
    ['6. 한 파일에 계속 이어 적어도 됩니다. 다시 올리면 이미 저장한 줄은 빼고 새 줄만 선택됩니다.'],
    ['7. 카드내역과 세금계산서를 따로 올렸다면 같은 거래를 여기에 또 적지 마세요.'],
]:
    guide.append(row)
guide.column_dimensions['A'].width = 100
guide['A1'].font = Font(bold=True, size=16)
for r in guide.iter_rows(min_row=2):
    r[0].alignment = Alignment(wrap_text=True, vertical='top')

ref = wb.create_sheet('목록')
for c, items in enumerate([cats, evs, incs, ['O', 'X']], 1):
    for i, t in enumerate(items, 1):
        ref.cell(i, c, t)
ref.sheet_state = 'hidden'
N = 3000


def sheet(name, cols):
    ws = wb.create_sheet(name)
    for c, (title, width, kind) in enumerate(cols, 1):
        h = ws.cell(1, c, title)
        h.font, h.fill = Font(bold=True), PatternFill('solid', fgColor='FFD84A')
        L = h.column_letter
        ws.column_dimensions[L].width = width
        rng = f'{L}2:{L}{N}'
        dv = None
        if kind == 'date':
            dv = DataValidation(type='date', operator='greaterThan', formula1='36526', allow_blank=True, showErrorMessage=True, error='2027-01-15처럼 날짜로 적어 주세요.')
        elif isinstance(kind, tuple):
            dv = DataValidation(type='list', formula1=f'목록!${kind[0]}$1:${kind[0]}${kind[1]}', allow_blank=True)
        if dv:
            ws.add_data_validation(dv)
            dv.add(rng)
        fmt = {'date': 'yyyy-mm-dd', 'won': '#,##0'}.get(kind if isinstance(kind, str) else '')
        if fmt:
            for r in range(2, 502):
                ws.cell(r, c).number_format = fmt
    ws.freeze_panes = 'A2'


sheet('수입', [('날짜', 14, 'date'), ('거래처', 24, ''), ('금액', 16, 'won'), ('종류', 30, ('C', len(incs))), ('부가세', 14, 'won'), ('메모', 30, '')])
sheet('비용', [('날짜', 14, 'date'), ('거래처', 24, ''), ('금액', 16, 'won'), ('항목', 28, ('A', len(cats))), ('증빙', 28, ('B', len(evs))), ('부가세 공제', 14, ('D', 2)), ('부가세', 14, 'won'), ('메모', 30, '')])
wb.move_sheet('목록', 2)
buf = io.BytesIO()
wb.save(buf)
(here / 'template.json').write_text(json.dumps({'xlsx': base64.b64encode(buf.getvalue()).decode()}))
