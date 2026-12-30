"""Makes the sample wardrobe of the test app: invented clothes, for trying things out.

    python samples/make_samples.py make 1 2 3    draw these sheets of 12 items with the image agent on this PC
    python samples/make_samples.py cut           cut all sheets into items, and make an overview to look at
    python samples/make_samples.py pack OUT.zip  put items and their details into the file the app reads

Pictures in progress are kept in the temporary folder. Needs Pillow, and for "make" the helper in pc-helper.
"""
import base64, io, json, sys, tempfile, time, uuid, zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

WORK = Path(tempfile.gettempdir()) / 'wardrobe-samples'
SIZE = (480, 640)
OCCASIONS = dict(c='casual', w='work', s='smart', f='formal', p='sport', o='outdoor', b='beach', h='home')
WHERE = {'tops': 'tshirt polo shirt blouse sweater hoodie tanktop', 'bottoms': 'jeans trousers chinos casualpants joggers leggings shorts skirt',
         'onepieces': 'dress jumpsuit swimsuit', 'outerwear': 'blazer jacket coat cardigan gilet', 'shoes': 'trainers dressshoes loafers boots heels sandals slippers flats',
         'bags': 'backpack tote handbag crossbody briefcase travelbag', 'accessories': 'belt hat scarf gloves tie watch sunglasses jewellery wallet'}

# Name | type | colours | pattern | warmth | occasions | what to draw | extras: rain, new, worn, or tags after #
SHEETS = ['''
White Crew Tee|tshirt|white|plain|1|csp|plain white crew-neck cotton T-shirt|
Black Crew Tee|tshirt|black|plain|1|csp|plain black crew-neck cotton T-shirt|
Grey Marl Tee|tshirt|grey|plain|1|cph|heather grey crew-neck T-shirt|worn
Navy Tee|tshirt|navy|plain|1|cp|plain navy blue crew-neck T-shirt|
Breton Striped Tee|tshirt|white navy|stripes|1|cs|white long-sleeve boat-neck T-shirt with thin navy stripes|
Olive Pocket Tee|tshirt|olive|plain|1|co|olive green T-shirt with a chest pocket|
Burgundy Tee|tshirt|burgundy|plain|1|c|burgundy crew-neck T-shirt|
Light Blue V-neck Tee|tshirt|lightblue|plain|1|c|light blue V-neck T-shirt|
Mountain Print Tee|tshirt|cream|graphic|1|co|cream T-shirt with a simple mountain line drawing on the chest, no text|
Wave Print Tee|tshirt|black|graphic|1|cb|black T-shirt with a white ocean wave drawing on the chest, no text|new
White Tank Top|tanktop|white|plain|1|cbh|white ribbed cotton tank top|
Black Training Vest|tanktop|black|plain|1|p|black breathable sports tank top|#Gym
''', '''
Navy Polo|polo|navy|plain|1|cw|navy blue pique polo shirt|
White Polo|polo|white|plain|1|cwp|white pique polo shirt|
Olive Polo|polo|olive|plain|1|cw|olive green pique polo shirt|
Burgundy Tipped Polo|polo|burgundy|plain|1|cs|burgundy polo shirt with thin cream tipping on collar and cuffs|
White Oxford Shirt|shirt|white|plain|1|cws|white button-down Oxford cotton shirt, long sleeves, chest pocket|
Light Blue Oxford Shirt|shirt|lightblue|plain|1|cws|light blue button-down Oxford cotton shirt, long sleeves|
Pale Pink Shirt|shirt|pink|plain|1|ws|pale pink cotton shirt, long sleeves|
Blue Striped Shirt|shirt|white blue|stripes|1|ws|white cotton shirt with fine blue vertical stripes, long sleeves|
White Dress Shirt|shirt|white|plain|1|wsf|crisp white formal dress shirt with a spread collar and French cuffs, no pocket|#Wedding
Black Shirt|shirt|black|plain|1|csf|black slim cotton shirt, long sleeves|
Denim Shirt|shirt|blue|plain|2|c|mid-blue denim shirt with snap buttons and two chest pockets|
Navy Linen Shirt|shirt|navy|textured|1|csb|navy blue linen shirt, long sleeves, natural linen texture|#Linen
''', '''
Red Flannel Shirt|shirt|red black|checks|2|co|red and black checked flannel shirt, long sleeves|
Green Gingham Shirt|shirt|green white|checks|1|c|green and white gingham checked cotton shirt|
Blue Batik Shirt|shirt|blue|other|1|csw|short-sleeve blue Indonesian batik shirt with traditional motifs|#Batik
Brown Batik Shirt|shirt|brown|other|1|swf|long-sleeve brown and gold Indonesian batik shirt with a traditional parang motif|#Batik,Wedding
White Linen Shirt|shirt|white|textured|1|csb|white linen shirt, long sleeves, natural linen texture|#Linen
Tropical Shirt|shirt|green|floral|1|cb|short-sleeve resort shirt with green palm leaves and flowers|
Beige Camp Shirt|shirt|beige|plain|1|cb|short-sleeve beige linen camp-collar shirt|#Linen
Navy Dotted Shirt|shirt|navy|dots|1|cs|navy cotton shirt with small white dots, long sleeves|
Light Blue Dress Shirt|shirt|lightblue|plain|1|wsf|light blue formal dress shirt with a cutaway collar|
Lavender Shirt|shirt|purple|plain|1|ws|pale lavender cotton shirt, long sleeves|new
Grey Mandarin Collar Shirt|shirt|grey|plain|1|cs|light grey shirt with a mandarin band collar, long sleeves|
Camouflage Overshirt|shirt|olive|camouflage|2|co|green camouflage cotton overshirt with two chest pockets|worn
''', '''
Ivory Silk Blouse|blouse|cream|plain|1|wsf|ivory silk blouse with long sleeves|
Black Bow Blouse|blouse|black|plain|1|ws|black chiffon blouse with a soft bow at the neck|
Floral Blouse|blouse|pink|floral|1|cs|pink blouse with a small floral print and long sleeves|
Blue Wrap Blouse|blouse|lightblue|plain|1|cw|light blue wrap blouse with three-quarter sleeves|
Dusty Pink Blouse|blouse|pink|textured|1|cs|dusty pink blouse with short puff sleeves|new
Emerald Satin Blouse|blouse|green|plain|1|s|emerald green satin blouse with long sleeves|
Navy Crew Sweater|sweater|navy|plain|3|cws|navy fine merino wool crew-neck sweater|
Cream Cable Knit|sweater|cream|textured|3|c|cream chunky cable-knit sweater|
Grey Turtleneck|sweater|grey|plain|3|cws|mid-grey wool turtleneck sweater|
Burgundy Cable Knit|sweater|burgundy|textured|3|cs|burgundy cable-knit wool sweater|
Camel V-neck Sweater|sweater|beige|plain|2|cws|camel V-neck cashmere sweater|
Green Lambswool Sweater|sweater|green|plain|3|c|dark green lambswool crew-neck sweater|worn
''', '''
Grey Hoodie|hoodie|grey|plain|2|cph|heather grey pullover hoodie with a front pocket|
Black Hoodie|hoodie|black|plain|2|cp|black pullover hoodie|
Navy Zip Hoodie|hoodie|navy|plain|2|cpo|navy zip-up hoodie|
Colour Block Hoodie|hoodie|white blue|colourblock|2|c|pullover hoodie in colour blocks of white, blue and red|new
Striped Sweater|sweater|navy cream|stripes|2|c|navy and cream striped knitted sweater|
Fair Isle Sweater|sweater|navy red|other|3|c|navy Fair Isle wool sweater with a red and white pattern across the chest|
Grey Cardigan|cardigan|grey|plain|2|cw|grey button-up wool cardigan|
Cream Long Cardigan|cardigan|cream|textured|2|ch|long open cream knitted cardigan|
Navy Cardigan|cardigan|navy|plain|2|cws|navy V-neck cardigan with buttons|
Navy Quilted Gilet|gilet|navy|textured|2|cwo|navy diamond-quilted sleeveless gilet|
Black Puffer Gilet|gilet|black|plain|3|co|black sleeveless puffer gilet|rain
Olive Fleece Gilet|gilet|olive|plain|2|co|olive green fleece gilet with a zip|
''', '''
Navy Blazer|blazer|navy|plain|2|wsf|navy wool single-breasted blazer with two buttons|
Charcoal Suit Jacket|blazer|grey|plain|2|wsf|charcoal grey wool suit jacket|
Beige Linen Blazer|blazer|beige|textured|1|cs|beige linen summer blazer|#Linen
Black Tuxedo Jacket|blazer|black|plain|2|f|black tuxedo jacket with satin lapels|#Wedding
Tweed Blazer|blazer|brown|checks|3|cws|brown checked tweed blazer|
Cream Blazer|blazer|cream|plain|2|ws|cream tailored women's blazer|new
Leather Jacket|jacket|black|plain|2|c|black leather biker jacket with zips|
Denim Jacket|jacket|blue|plain|2|c|mid-blue denim jacket|
Olive Bomber|jacket|olive|plain|2|c|olive green bomber jacket|
Yellow Raincoat|jacket|yellow|plain|2|co|yellow hooded raincoat|rain
Navy Windbreaker|jacket|navy|plain|1|cpo|navy lightweight hooded windbreaker|rain
Brown Suede Jacket|jacket|brown|plain|2|cs|brown suede trucker jacket|
''', '''
Camel Wool Coat|coat|beige|plain|3|cws|long camel wool coat|
Black Overcoat|coat|black|plain|3|wsf|long black wool overcoat|
Beige Trench Coat|coat|beige|plain|2|cws|beige belted trench coat|rain
Navy Puffer Coat|coat|navy|plain|3|co|navy hooded puffer coat|rain
Grey Checked Coat|coat|grey|checks|3|cws|grey wool coat with a subtle check|
Olive Parka|coat|olive|plain|3|co|olive green parka with a hood|rain
Little Black Dress|dress|black|plain|1|sf|simple black knee-length sleeveless dress|
Red Wrap Dress|dress|red|plain|1|s|red midi wrap dress with short sleeves|
Floral Summer Dress|dress|blue|floral|1|cb|light blue summer dress with a floral print|
Navy Shift Dress|dress|navy|plain|1|ws|navy tailored knee-length shift dress for work|
Emerald Evening Gown|dress|green|plain|1|f|long emerald green satin evening gown|#Wedding
White Linen Sundress|dress|white|textured|1|cb|white linen sundress with thin straps|#Linen
''', '''
Denim Shirt Dress|dress|blue|plain|2|c|blue denim shirt dress with a belt|
Black Jumpsuit|jumpsuit|black|plain|1|sf|elegant black wide-leg jumpsuit|
Olive Utility Jumpsuit|jumpsuit|olive|plain|2|c|olive green utility jumpsuit with pockets|
Striped Knit Dress|dress|cream black|stripes|2|cs|cream knitted midi dress with thin black stripes|
Black Swimsuit|swimsuit|black|plain|1|bp|plain black one-piece swimsuit|
Floral Swimsuit|swimsuit|pink|floral|1|b|pink one-piece swimsuit with a tropical floral print|
Navy Chino Shorts|shorts|navy|plain|1|cb|navy cotton chino shorts|
Khaki Shorts|shorts|beige|plain|1|cb|khaki beige cotton chino shorts|
Olive Cargo Shorts|shorts|olive|plain|1|co|olive green cargo shorts with side pockets|worn
Black Running Shorts|shorts|black|plain|1|p|black lightweight running shorts|#Gym
Blue Swim Shorts|shorts|blue|plain|1|b|bright blue swim shorts with a white drawstring|
Denim Shorts|shorts|lightblue|plain|1|cb|light-wash denim shorts|
''', '''
Indigo Jeans|jeans|navy|plain|2|cs|dark indigo straight jeans|
Light Wash Jeans|jeans|lightblue|plain|2|c|light-wash blue straight jeans|worn
Black Jeans|jeans|black|plain|2|cs|black slim jeans|
Grey Jeans|jeans|grey|plain|2|c|mid-grey slim jeans|
White Jeans|jeans|white|plain|2|cs|white straight jeans|
Beige Chinos|chinos|beige|plain|1|cws|beige slim cotton chinos|
Navy Chinos|chinos|navy|plain|1|cws|navy slim cotton chinos|
Olive Chinos|chinos|olive|plain|1|c|olive green cotton chinos|
Grey Chinos|chinos|grey|plain|1|cw|light grey cotton chinos|
Burgundy Chinos|chinos|burgundy|plain|1|c|burgundy cotton chinos|
Charcoal Trousers|trousers|grey|plain|2|wsf|charcoal grey wool dress trousers with a crease|
Navy Dress Trousers|trousers|navy|plain|2|wsf|navy wool dress trousers with a crease|
''', '''
Black Dress Trousers|trousers|black|plain|2|wsf|black wool dress trousers with a crease|
Light Grey Trousers|trousers|grey|plain|1|ws|light grey tailored trousers with a crease|
Beige Linen Trousers|trousers|beige|textured|1|csb|beige linen trousers|#Linen
Camel Wide-leg Trousers|trousers|brown|plain|2|ws|camel high-waisted wide-leg trousers|
Grey Checked Trousers|trousers|grey|checks|2|ws|grey tailored trousers with a fine glen check|
Olive Cargo Pants|casualpants|olive|plain|2|co|olive green cargo trousers with side pockets|
Brown Corduroys|casualpants|brown|textured|2|c|brown corduroy trousers|
Black Drawstring Pants|casualpants|black|plain|1|ch|black relaxed cotton trousers with a drawstring|
Grey Joggers|joggers|grey|plain|2|cph|heather grey joggers with elastic cuffs|
Black Joggers|joggers|black|plain|2|cp|black joggers with elastic cuffs|
Navy Track Pants|joggers|navy|stripes|1|p|navy track trousers with two white side stripes|#Gym
Black Leggings|leggings|black|plain|1|p|black sports leggings|#Gym
''', '''
Black Pencil Skirt|skirt|black|plain|2|wsf|black knee-length pencil skirt|
Beige Pleated Skirt|skirt|beige|plain|1|cws|beige pleated midi skirt|
Denim Skirt|skirt|blue|plain|2|c|blue knee-length denim skirt with buttons|
Floral Midi Skirt|skirt|navy|floral|1|cs|navy midi skirt with a floral print|
Tartan Skirt|skirt|red green|checks|2|c|red and green tartan wool skirt|
Navy A-line Skirt|skirt|navy|plain|1|cw|navy A-line knee-length skirt|
Black Court Heels|heels|black|plain|1|wsf|pair of black leather court shoes with a mid heel|
Nude Heels|heels|beige|plain|1|wsf|pair of nude beige pointed heels|
Red Heels|heels|red|plain|1|sf|pair of red suede high heels|
Gold Strappy Heels|heels|metallic|plain|1|sf|pair of gold strappy heeled sandals|#Wedding
Navy Ballet Flats|flats|navy|plain|1|cw|pair of navy leather ballet flats|
Tan Leather Sandals|sandals|brown|plain|1|cb|pair of flat tan leather sandals|
''', '''
White Leather Trainers|trainers|white|plain|1|cs|pair of minimalist white leather trainers|
Black Trainers|trainers|black|plain|1|c|pair of black low-top trainers with white soles|
Grey Running Shoes|trainers|grey|plain|1|p|pair of grey mesh running shoes|#Gym
Navy Canvas Shoes|trainers|navy|plain|1|c|pair of navy canvas lace-up plimsolls with white soles|worn
Red High-tops|trainers|red|plain|1|c|pair of red canvas high-top trainers|
Beige Suede Trainers|trainers|beige|plain|1|cs|pair of beige suede low-top trainers|new
Brown Penny Loafers|loafers|brown|plain|1|cws|pair of brown leather penny loafers|
Black Loafers|loafers|black|plain|1|wsf|pair of polished black leather loafers|
Navy Suede Driving Shoes|loafers|navy|plain|1|cs|pair of navy suede driving moccasins|
Black Oxfords|dressshoes|black|plain|1|wsf|pair of polished black leather Oxford shoes with laces|#Wedding
Brown Brogues|dressshoes|brown|plain|1|ws|pair of brown leather brogues with laces|
Burgundy Derby Shoes|dressshoes|burgundy|plain|1|ws|pair of dark burgundy leather Derby shoes with laces|
''', '''
Tan Chelsea Boots|boots|brown|plain|2|cs|pair of tan suede Chelsea boots|
Black Chelsea Boots|boots|black|plain|2|cws|pair of black leather Chelsea boots|
Hiking Boots|boots|brown|plain|3|o|pair of brown leather hiking boots with red laces|rain
Black Ankle Boots|boots|black|plain|2|cs|pair of black leather ankle boots with a block heel|
Green Rain Boots|boots|green|plain|2|o|pair of dark green rubber rain boots|rain
Black Sliders|slippers|black|plain|1|bh|pair of black rubber pool sliders|
Grey House Slippers|slippers|grey|plain|2|h|pair of grey felt house slippers|worn
Brown Flip-flops|sandals|brown|plain|1|cb|pair of brown leather flip-flops|
Black Sport Sandals|sandals|black|plain|1|cob|pair of black outdoor sport sandals with straps|
White Slip-ons|trainers|white|plain|1|c|pair of white canvas slip-on shoes|
Black Backpack|backpack|black|plain|1|cw|minimalist black backpack|rain
Navy Hiking Backpack|backpack|navy|plain|1|co|navy outdoor backpack with orange details|rain
''', '''
Canvas Tote|tote|cream|plain|1|cb|natural cream canvas tote bag|
Tan Leather Tote|tote|brown|plain|1|cw|tan leather tote bag|
Black Handbag|handbag|black|plain|1|wsf|structured black leather handbag|
Burgundy Handbag|handbag|burgundy|plain|1|s|small burgundy leather handbag with a gold clasp|
Brown Crossbody Bag|crossbody|brown|plain|1|c|brown leather crossbody bag with a long strap|
Black Sling Bag|crossbody|black|plain|1|co|small black nylon sling bag|rain
Brown Briefcase|briefcase|brown|plain|1|wf|brown leather briefcase|
Navy Weekend Bag|travelbag|navy|plain|1|c|navy canvas weekend duffel bag with leather handles|#Travel
Black Leather Belt|belt|black|plain|1|wsf|black leather dress belt with a silver buckle, coiled|
Brown Leather Belt|belt|brown|plain|1|cws|brown leather belt with a brass buckle, coiled|
Woven Belt|belt|beige|textured|1|c|beige woven belt with a leather buckle strap, coiled|
Straw Hat|hat|beige|textured|1|cb|natural straw panama hat with a black band|
''', '''
Silver Dress Watch|watch|black metallic|plain|1|wsf|silver wristwatch with a white dial and a black leather strap|
Gold Watch|watch|metallic brown|plain|1|sf|gold wristwatch with a brown leather strap|
Black Sport Watch|watch|black|plain|1|cpo|black digital sports watch with a rubber strap, blank display|rain
Steel Diver Watch|watch|metallic|plain|1|cwo|steel diver's watch with a blue dial and a steel bracelet|rain
Navy Silk Tie|tie|navy|plain|1|wf|navy silk tie, rolled out flat|
Burgundy Dotted Tie|tie|burgundy|dots|1|wsf|burgundy silk tie with small white dots, rolled out flat|
Grey Striped Tie|tie|grey|stripes|1|wf|grey silk tie with diagonal stripes, rolled out flat|
Black Bow Tie|tie|black|plain|1|f|black satin bow tie|#Wedding
Grey Wool Scarf|scarf|grey|plain|3|cws|grey wool scarf with fringes, neatly folded|
Red Checked Scarf|scarf|red|checks|3|c|red tartan wool scarf with fringes, neatly folded|
Silk Scarf|scarf|pink|floral|1|s|square silk scarf with a pink floral print, neatly folded|
Navy Beanie|hat|navy|plain|3|co|navy ribbed wool beanie|
''', '''
Navy Baseball Cap|hat|navy|plain|1|cp|plain navy baseball cap|
Beige Bucket Hat|hat|beige|plain|1|cob|beige cotton bucket hat|
Black Sunglasses|sunglasses|black|plain|1|cb|black square-frame sunglasses|
Tortoiseshell Sunglasses|sunglasses|brown|other|1|cs|round tortoiseshell sunglasses|
Gold Aviators|sunglasses|metallic|plain|1|c|gold aviator sunglasses with green lenses|
Black Leather Gloves|gloves|black|plain|3|wsf|pair of black leather gloves, side by side|
Grey Knit Gloves|gloves|grey|textured|3|co|pair of grey knitted gloves, side by side|
Gold Necklace|jewellery|metallic|plain|1|csf|fine gold chain necklace with a small round pendant|
Pearl Earrings|jewellery|white|plain|1|wsf|pair of large pearl stud earrings, close together|#Wedding
Silver Bracelet|jewellery|metallic|plain|1|cs|silver chain bracelet|
Brown Leather Bracelet|jewellery|brown|textured|1|c|braided brown leather bracelet|
Brown Wallet|wallet|brown|plain|1|cw|brown leather bifold wallet, closed|
''', '''
Dark Navy Polo|polo|navy|plain|1|cw|navy blue pique polo shirt with short sleeves|
Navy Knitted Polo|polo|navy|plain|1|cs|navy fine-knit cotton polo shirt with long sleeves and a ribbed hem|
Plain Black Tee|tshirt|black|plain|1|csp|plain black crew-neck cotton T-shirt|
Black V-neck Tee|tshirt|black|plain|1|cs|plain black cotton T-shirt with a deep V-neck|
Slim Black V-neck Tee|tshirt|black|plain|1|cs|plain black cotton T-shirt with a deep V-neck, slim fit|
White Summer Shirt|shirt|white|plain|1|csb|white linen shirt with rolled-up sleeves and a relaxed collar, loose weave|unknown
White High-tops|trainers|white|plain|1|c|pair of white leather high-top trainers|
Chunky White Trainers|trainers|white|plain|1|c|pair of chunky white leather trainers with thick soles|
Sand Chinos|chinos|beige|plain|1|cws|beige slim cotton chinos|
Wide Beige Chinos|chinos|beige|plain|1|cw|beige wide-leg cotton chinos with front pleats|
Casual Black Belt|belt|black|plain|1|c|wide black leather belt with a dark matte buckle and visible stitching, coiled|
Braided Black Belt|belt|black|plain|1|cs|braided black leather belt with a silver buckle, coiled|
''']


# What the pictures show is made of. The first word that is found in the description decides, then the type.
WORDS = dict(linen='linen', denim='denim', suede='suede', leather='leather', silk='silk', satin='silk', chiffon='synthetic', wool='wool', cashmere='wool', tweed='wool',
             tartan='wool', felt='wool', fleece='synthetic', puffer='synthetic', quilted='synthetic', mesh='synthetic', nylon='synthetic', rubber='synthetic', canvas='cotton',
             cotton='cotton', corduroy='cotton', gold='other', silver='other', steel='other', pearl='other', straw='other')
BY_TYPE = dict(sweater='wool', cardigan='wool', blazer='wool', coat='wool', trousers='wool', swimsuit='synthetic', leggings='synthetic', jeans='denim', sunglasses='other',
               dressshoes='leather', loafers='leather', heels='leather', boots='leather', travelbag='cotton', backpack='synthetic', gloves='wool', scarf='wool', watch='other', belt='cotton')
EXACT = {'Black Training Vest': 'synthetic', 'Black Running Shorts': 'synthetic', 'Blue Swim Shorts': 'synthetic', 'Navy Track Pants': 'synthetic', 'Yellow Raincoat': 'synthetic',
         'Navy Windbreaker': 'synthetic', 'Olive Bomber': 'synthetic', 'Beige Trench Coat': 'cotton', 'Olive Parka': 'cotton', 'Black Leggings': 'synthetic', 'Black Sport Sandals': 'synthetic',
         'Black Trainers': 'leather', 'Black Tuxedo Jacket': 'wool', 'Navy Baseball Cap': 'cotton', 'Silver Dress Watch': 'other', 'Gold Watch': 'other', 'Red High-tops': 'cotton',
         'Gold Strappy Heels': 'leather', 'Hiking Boots': 'leather', 'Camel Wide-leg Trousers': 'wool', 'Red Wrap Dress': 'synthetic', 'Little Black Dress': 'synthetic',
         'Black Jumpsuit': 'synthetic', 'Beige Pleated Skirt': 'synthetic', 'Black Pencil Skirt': 'wool', 'Navy Shift Dress': 'wool', 'Black Leather Belt': 'leather', 'Woven Belt': 'cotton',
         'Brown Batik Shirt': 'cotton', 'Navy Weekend Bag': 'cotton'}


def material(name, type, drawn):
    return EXACT.get(name) or next((m for w, m in WORDS.items() if w in drawn.replace('-', ' ').split()), None) or BY_TYPE.get(type, 'cotton')


def items():
    found = []
    for s, sheet in enumerate(SHEETS):
        for n, line in enumerate(sheet.strip().splitlines()):
            name, type, colours, pattern, warmth, when, draw, extra = line.split('|')
            words, _, tags = extra.partition('#')
            category = next(c for c, types in WHERE.items() if type in types.split())
            found.append({'id': f'{s + 1:02}-{n + 1:02}', 'draw': draw, 'details': {
                'name': name, 'category': category, 'type': 'other' if type == 'flats' else type, 'colours': colours.split(), 'pattern': pattern,
                'material': None if 'unknown' in words else material(name, type, draw),
                'warmth': int(warmth), 'occasions': [OCCASIONS[o] for o in when], 'rain': 'rain' in words,
                'condition': 'worn' if 'worn' in words else 'new' if 'new' in words else 'good', 'tags': [t for t in tags.split(',') if t]}})
    return found


def prompt(sheet):
    wanted = [i['draw'] for i in items() if i['id'].startswith(f'{sheet:02}-')]
    return ('A product contact sheet for an online clothes store: exactly 12 separate items in a strict grid of 4 columns and 3 rows on one seamless pure white background (#FFFFFF). '
            'Each item is a photorealistic flat-lay photo from directly above, neatly laid flat, no person, mannequin or hanger, with natural fabric texture, seams and soft even light. '
            'Each item is centred in its own cell, fills about three quarters of it, and is complete. Wide empty white space between all items: nothing touches, overlaps or is cut off. '
            'No grid lines, borders, text, labels, brand names or logos. In reading order, left to right and top to bottom: '
            + '; '.join(f'{n}. {d}' for n, d in enumerate(wanted, 1)) + '.')


def draw(sheet):
    import helper as h
    text = ('Make one picture with the image_generate tool, from text only, without an input picture. Use aspect_ratio="landscape" and exactly this prompt:\n\n'
            + prompt(sheet) + '\n\nMake only one picture. Then reply with exactly one line: MEDIA: followed by the full path of the finished picture. '
            'If it did not work, reply with one short sentence saying why.')
    began = time.time()
    try:
        content = h.ask(h.load_config(), {'id': str(uuid.uuid4()), 'tries': 1}, 'draw', text, timeout=240)
        inline, named = h.PICTURE.search(content), h.MEDIA.search(content)
        if inline:
            data = base64.b64decode(inline.group(1))
        elif named:
            file = Path(named.group(1).strip()).expanduser().resolve(strict=True)
            if not any(file.is_relative_to(r) for r in h.picture_folders()):
                return f'{sheet}: a picture in an unexpected place'
            data = file.read_bytes()
        else:
            return f'{sheet}: no picture. {content[:160]}'
        (WORK / f'sheet{sheet:02}.png').write_bytes(h.check_picture(data))
        return f'{sheet}: done in {time.time() - began:.0f} s'
    except (h.Away, h.Failed, OSError) as e:
        return f'{sheet}: {e}'


def cut(sheet):
    """The 12 items of a sheet, each on a white ground of its own."""
    from PIL import Image, ImageFilter
    im = Image.open(WORK / f'sheet{sheet:02}.png').convert('RGB')
    w, h = im.size
    ink = im.convert('L').point(lambda v: 255 if v < 246 else 0).filter(ImageFilter.MedianFilter(3))

    def spans(length, strip, parts):
        """Where there is something, gathered by the row or column it belongs to"""
        runs, start = [], None
        for k in range(length + 1):
            full = k < length and ink.crop(strip(k)).getbbox() is not None
            if full and start is None:
                start = k
            elif not full and start is not None:
                if k - start > 5:
                    runs.append((start, k))
                start = None
        cells = [[r for r in runs if int((r[0] + r[1]) / 2 / length * parts) == p] for p in range(parts)]
        return [(c[0][0], c[-1][1]) if c else None for c in cells], len(runs)

    rows, _ = spans(h, lambda y: (0, y, w, y + 1), 3)
    if None in rows:
        raise ValueError(f'sheet {sheet}: rows are not apart')
    out = []
    for top, low in rows:
        cols, _ = spans(w, lambda x: (x, top, x + 1, low), 4)
        if None in cols:
            raise ValueError(f'sheet {sheet}: columns are not apart')
        for left, right in cols:
            box = ink.crop((left, top, right, low)).getbbox()
            part = im.crop((max(0, left + box[0] - 3), max(0, top + box[1] - 3), min(w, left + box[2] + 3), min(h, top + box[3] + 3)))
            r, g, b = part.split()
            from PIL import ImageChops
            pale = ImageChops.darker(ImageChops.darker(r, g), b).point(lambda v: 255 if v >= 250 else 0)
            part.paste((255, 255, 255), mask=pale)
            scale = min(SIZE[0] * .84 / part.width, SIZE[1] * .84 / part.height)
            part = part.resize((round(part.width * scale), round(part.height * scale)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.2, 60, 2))
            page = Image.new('RGB', SIZE, 'white')
            page.paste(part, ((SIZE[0] - part.width) // 2, (SIZE[1] - part.height) // 2))
            out.append(page)
    return out


def overview():
    from PIL import Image
    made = sorted(int(f.stem[5:]) for f in WORK.glob('sheet??.png'))
    pages = Image.new('RGB', (12 * 122, len(made) * 162), '#c9d2df')
    for y, sheet in enumerate(made):
        try:
            for x, page in enumerate(cut(sheet)):
                pages.paste(page.resize((120, 160)), (x * 122 + 1, y * 162 + 1))
        except ValueError as e:
            print(e)
    pages.save(WORK / 'overview.png')
    print('sheets', made)


def pack(out):
    every = items()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_STORED) as z:
        z.writestr('items.json', json.dumps([{'id': i['id'], **i['details']} for i in every], separators=(',', ':')))
        for sheet in range(1, len(SHEETS) + 1):
            for n, page in enumerate(cut(sheet), 1):
                data = io.BytesIO()
                page.save(data, 'JPEG', quality=84, optimize=True)
                z.writestr(f'{sheet:02}-{n:02}.jpg', data.getvalue())
    print(len(every), 'items', Path(out).stat().st_size, 'bytes')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    WORK.mkdir(exist_ok=True)
    if sys.argv[1] == 'make':
        with ThreadPoolExecutor(2) as two:
            print('\n'.join(two.map(draw, map(int, sys.argv[2:]))))
    elif sys.argv[1] == 'cut':
        overview()
    elif sys.argv[1] == 'pack':
        pack(sys.argv[2])
