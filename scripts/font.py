# Makes extension/fonts/inter-display-light.woff2: Inter Display Light, cut down to the
# characters the popup draws in it (the count, the wordmark, punctuation).
#
# Source: InterVariable.woff2 from the inter-ui 4.1.1 npm package (OFL-1.1). Its opsz
# axis at 32 is Inter Display; wght 300 is Light.
#   npm pack inter-ui@4.1.1, unpack it, then:
#   python -P scripts/font.py <path to package/variable/InterVariable.woff2>
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

out = Path(__file__).resolve().parent.parent / 'extension' / 'fonts' / 'inter-display-light.woff2'

font = instantiateVariableFont(TTFont(sys.argv[1]), {'opsz': 32, 'wght': 300})
# Basic Latin, no-break space, middle dot, en and em dash, right quote, ellipsis, Λ.
chars = [*range(0x20, 0x7F), 0xA0, 0xB7, 0x2013, 0x2014, 0x2019, 0x2026, 0x39B]
options = subset.Options()
options.flavor = 'woff2'
options.layout_features = ['kern', 'tnum', 'lnum']  # tabular digits keep the count from jittering
options.name_IDs = [0, 1, 2, 3, 4, 5, 6]  # keep the copyright and licence names
subsetter = subset.Subsetter(options)
subsetter.populate(unicodes=chars)
subsetter.subset(font)
out.parent.mkdir(exist_ok=True)
font.flavor = 'woff2'
font.save(out)
print(out, out.stat().st_size, 'bytes')
