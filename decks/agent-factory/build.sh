#!/bin/sh
# CanvaのPDFからこの登壇のスライドのHTMLを作り直す。配置と動きはlayout.jsonに書いてある。使い方: build.sh [PDF]
# PDFを省略すると、このフォルダのslides.pdfを使う。slides.pdfはgitで管理していない
cd "$(dirname "$0")"
python3 ../../tools/pdf2deck/build.py "${1:-slides.pdf}" slides \
  --title "Agents inside a factory of agents inside a factory of..." --timeline 2,3,4 --layout layout.json --insert 4:intro --replace 1:cover
