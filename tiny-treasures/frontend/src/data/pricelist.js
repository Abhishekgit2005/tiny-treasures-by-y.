// Starting prices from the Tiny Treasures price list (rupees). The final price is quoted by the studio.
export const EXTRAS = [
  ['Name personalisation', 50],
  ['Custom colour combination', 50],
  ['Extra detailing', 100],
  ['Premium embellishments', 150],
]
export const EXTRAS_NOTE = 'Extra detailing starts at +₹100 and premium embellishments at +₹150. Complex custom designs are quoted separately. Shipping is charged at actual cost. Gift packaging is charged separately.'

const S = (...pairs) => pairs.map(([size, price]) => ({ size, price }))

export const GROUPS = [
  { name: 'Paintings', items: [
    { item: 'Normal painting', sizes: S(['4 x 6 in', 249], ['6 x 8 in', 349], ['8 x 10 in', 549], ['10 x 12 in', 699], ['12 x 16 in', 999], ['16 x 20 in', 1499]) },
    { item: 'Bead dazzled painting', sizes: S(['4 x 6 in', 399], ['6 x 8 in', 549], ['8 x 10 in', 799], ['10 x 12 in', 999], ['12 x 16 in', 1399], ['16 x 20 in', 1999]) },
    { item: 'Textured artwork', sizes: S(['6 x 8 in', 499], ['8 x 10 in', 749], ['12 x 16 in', 1299]) },
    { item: 'Decorative painting', sizes: S(['5 x 7 in', 299], ['8 x 10 in', 499], ['12 x 16 in', 899]) },
  ] },
  { name: 'Frames, plaques and gifts', items: [
    { item: 'Decorative frame', sizes: S(['4 x 6 in', 299], ['5 x 7 in', 449], ['8 x 10 in', 699]) },
    { item: 'Custom name plaque', sizes: S(['6 x 6 in', 449], ['8 x 8 in', 699], ['10 x 10 in', 899], ['12 x 12 in', 1199]) },
    { item: 'Custom name gift', sizes: S(['4 x 4 in', 299], ['6 x 6 in', 449], ['8 x 8 in', 699]) },
    { item: 'Handmade gift set', sizes: S(['Mini', 499], ['Medium', 899], ['Premium', 1499]) },
  ] },
  { name: 'Mirrors', items: [
    { item: 'Mirror, basic decor', sizes: S(['4-5 in', 299], ['5-7 in', 449], ['8-10 in', 599], ['12 in', 899], ['14-16 in', 1199]) },
    { item: 'Mirror, detailed decor', sizes: S(['4-5 in', 449], ['5-7 in', 649], ['8-10 in', 899], ['12 in', 1299], ['14-16 in', 1699]) },
  ] },
  { name: 'Bags and accessories', items: [
    { item: 'Denim bag', sizes: S(['Mini 8 x 10 in', 499], ['Small 10 x 12 in', 599], ['Regular 12 x 14 in', 799], ['Large tote 14 x 16 in', 999], ['Premium customised 12 x 14 in', 1199], ['Heavily embellished 14 x 16 in', 1499]) },
    { item: 'Beadwork tote, basic', sizes: S(['10 x 12 in', 499], ['12 x 14 in', 699], ['14 x 16 in', 899], ['16 x 18 in', 1099]) },
    { item: 'Beadwork tote, heavy', sizes: S(['10 x 12 in', 799], ['12 x 14 in', 999], ['14 x 16 in', 1299], ['16 x 18 in', 1599]) },
    { item: 'Bag charm', sizes: S(['3-5 cm', 149], ['6-8 cm', 249], ['9-12 cm', 349]) },
    { item: 'Customised accessory', sizes: S(['Small', 199], ['Medium', 299], ['Large', 499]) },
  ] },
  { name: 'Clay creations', items: [
    { item: 'Clay phone grip', sizes: S(['4-5 cm', 199]) },
    { item: 'Clay incense holder', sizes: S(['8-12 cm', 299]) },
    { item: 'Clay coasters', sizes: S(['Set of 2', 349], ['Set of 4', 599]) },
  ] },
  { name: 'Fridge magnets', items: [
    { item: 'Clay magnet', sizes: S(['5-6 cm', 149], ['7-8 cm', 199], ['9-10 cm', 249]) },
    { item: 'Hot glue glitter magnet', sizes: S(['3-4 cm', 79], ['5-6 cm', 99], ['7-8 cm', 149], ['9-10 cm', 179]) },
    { item: 'Clay magnet combo set', sizes: S(['2 magnets', 249], ['3 magnets', 349], ['4 magnets', 449], ['5 magnets', 649]) },
    { item: 'Hot glue magnet combo set', sizes: S(['2 magnets', 149], ['3 magnets', 249], ['4 magnets', 299], ['5 magnets', 449]) },
  ] },
  { name: 'Something else, quoted for you', items: [
    { item: 'Mobile or jewellery stand', sizes: [] },
    { item: 'Wall decor or custom home decor', sizes: [] },
    { item: 'Holder (specs, polaroid, tea light, candle, ring)', sizes: [] },
    { item: 'Lip balm or lighter case', sizes: [] },
    { item: 'Trinket, tray or paperweight', sizes: [] },
    { item: 'Beaded frame or custom beadwork', sizes: [] },
    { item: 'My own idea', sizes: [] },
  ] },
]
