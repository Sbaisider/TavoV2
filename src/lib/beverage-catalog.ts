/**
 * Catalogo di riferimento bevande: mappa il nome di un prodotto (es. dalla bolla
 * OCR) a una CATEGORIA canonica fine (per tipo). Serve a far "mettere la categoria
 * da sola" quando si crea un prodotto nuovo dal carico bolla.
 *
 * Granularità FINE (decisione 2026-06-13): Vodka / Gin / Rum / Whisky / Tequila /
 * Brandy & Cognac / Grappa / Liquori / Amari / Aperitivi / Vermouth / Birra / Vino /
 * Spumante / Energy drink / Bibite / Acqua / Succhi / Mixer / Sciroppi / Caffè & Tè.
 *
 * Non è esaustivo ("tutti gli alcolici del mondo") ma copre i marchi/keyword più
 * comuni nei locali italiani ed è banale da estendere: aggiungi keyword alla regola
 * giusta. L'ORDINE conta: la prima regola che combacia vince, quindi le categorie
 * più specifiche/ambigue vanno prima di quelle generiche.
 */

export const BEVERAGE_CATEGORIES = [
  "Vodka",
  "Gin",
  "Rum",
  "Whisky",
  "Tequila",
  "Brandy & Cognac",
  "Grappa",
  "Liquori",
  "Amari",
  "Aperitivi",
  "Vermouth",
  "Birra",
  "Vino",
  "Spumante",
  "Energy drink",
  "Bibite",
  "Acqua",
  "Succhi",
  "Mixer",
  "Sciroppi",
  "Caffè & Tè",
] as const;

export type BeverageCategory = (typeof BEVERAGE_CATEGORIES)[number];

type Rule = { category: BeverageCategory; keywords: string[] };

/** Ordine = priorità. Voci ambigue prima delle generiche. */
const BEVERAGE_RULES: Rule[] = [
  {
    category: "Energy drink",
    keywords: ["red bull", "redbull", "monster", "rockstar", "burn energy", "burn", "energy drink", "energydrink"],
  },
  {
    category: "Mixer",
    keywords: [
      "tonica", "tonic", "acqua tonica", "soda water", "club soda", "ginger beer",
      "sweet sour", "sweet & sour", "sweet and sour", "sour mix", "lime juice",
      "succo di lime", "grenadine", "granatina", "cordial", "fever tree", "fever-tree",
      "thomas henry",
    ],
  },
  {
    category: "Bibite",
    keywords: [
      "coca cola", "cocacola", "coca-cola", "coca", "pepsi", "fanta", "sprite",
      "chinotto", "aranciata", "gassosa", "gazzosa", "lemonsoda", "oransoda", "spuma",
      "ginger ale", "cedrata", "tassoni", "schweppes lemon", "seven up", "7up", "7 up",
      "molecola", "spritz pronto",
    ],
  },
  {
    category: "Acqua",
    keywords: [
      "acqua", "water", "panna", "levissima", "san benedetto", "ferrarelle",
      "sant anna", "santanna", "lauretana", "smeraldina", "rocchetta", "uliveto",
      "vera", "lete", "gaudianello",
    ],
  },
  {
    category: "Succhi",
    keywords: [
      "succo", "succhi", "juice", "nettare", "polpa", "pago", "yoga", "skipper",
      "santal", "derby", "fruttini", "ace",
    ],
  },
  {
    category: "Sciroppi",
    keywords: ["sciroppo", "sciroppi", "syrup", "monin", "fabbri", "toschi", "orzata"],
  },
  {
    category: "Caffè & Tè",
    keywords: [
      "caffe", "coffee", "espresso", "lavazza", "illy", "borbone", "kimbo", "nespresso",
      "estathe", "este the", "lipton", "twinings", "tea", "infuso", "camomilla",
    ],
  },
  {
    category: "Birra",
    keywords: [
      "birra", "beer", "lager", "pilsner", "weiss", "weizen", "ipa", "ale", "stout",
      "peroni", "nastro azzurro", "moretti", "ichnusa", "heineken", "corona", "ceres",
      "tennent", "tennents", "becks", "beck s", "carlsberg", "tuborg", "guinness",
      "paulaner", "franziskaner", "leffe", "menabrea", "poretti", "forst", "dreher",
      "estrella", "warsteiner",
    ],
  },
  {
    category: "Spumante",
    keywords: [
      "spumante", "prosecco", "champagne", "franciacorta", "cava", "asti", "brut",
      "metodo classico", "millesimato", "moet", "veuve clicquot", "ferrari trento",
      "mumm", "dom perignon", "valdobbiadene",
    ],
  },
  {
    category: "Vino",
    keywords: [
      "vino", "wine", "doc", "docg", "igt", "chardonnay",
      "merlot", "cabernet", "sauvignon", "pinot", "chianti", "lambrusco", "montepulciano",
      "nero d avola", "primitivo", "vermentino", "barolo", "barbera", "negroamaro",
      "sangiovese", "syrah", "muller thurgau", "gewurztraminer",
    ],
  },
  {
    category: "Aperitivi",
    keywords: ["aperol", "campari", "select", "crodino", "aperitivo", "china martini", "bitter", "sanbitter", "san bitter", "cynar"],
  },
  {
    category: "Amari",
    keywords: [
      "amaro", "averna", "montenegro", "fernet", "branca", "braulio", "ramazzotti",
      "jagermeister", "jager", "unicum", "lucano", "petrus", "del capo", "vecchio amaro",
      "underberg",
    ],
  },
  {
    category: "Vermouth",
    keywords: ["vermouth", "vermut", "martini", "cinzano", "carpano", "punt e mes", "punt mes", "antica formula", "noilly prat"],
  },
  {
    category: "Liquori",
    keywords: [
      "liquore", "limoncello", "sambuca", "molinari", "baileys", "amaretto", "disaronno",
      "cointreau", "grand marnier", "passoa", "triple sec", "curacao", "frangelico",
      "drambuie", "midori", "chartreuse", "kahlua", "southern comfort", "malibu",
      "maraschino", "nocino", "mirto", "meloncello", "pastis", "ouzo", "advocaat", "vov",
    ],
  },
  {
    category: "Grappa",
    keywords: ["grappa", "nardini", "nonino", "sibona", "berta", "candolini", "poli", "distillato di vinaccia"],
  },
  {
    category: "Brandy & Cognac",
    keywords: [
      "cognac", "brandy", "armagnac", "hennessy", "remy martin", "martell", "courvoisier",
      "vecchia romagna", "stock 84", "vsop", "calvados",
    ],
  },
  {
    category: "Tequila",
    keywords: ["tequila", "mezcal", "jose cuervo", "cuervo", "patron", "olmeca", "sierra tequila", "don julio", "espolon"],
  },
  {
    category: "Whisky",
    keywords: [
      "whisky", "whiskey", "bourbon", "scotch", "jack daniel", "jameson", "jim beam",
      "ballantine", "ballantines", "johnnie walker", "j&b", "chivas", "glenfiddich",
      "glenlivet", "macallan", "talisker", "lagavulin", "laphroaig", "tullamore",
      "crown royal", "famous grouse", "dewar", "bushmills", "maker s mark", "wild turkey",
      "jagermeister whisky",
    ],
  },
  {
    category: "Rum",
    keywords: [
      "rum", "ron", "bacardi", "havana", "pampero", "zacapa", "brugal", "diplomatico",
      "captain morgan", "santa teresa", "kraken", "appleton", "matusalem", "mount gay",
      "plantation",
    ],
  },
  {
    category: "Gin",
    keywords: [
      "gin", "gordon", "tanqueray", "bombay", "hendrick", "beefeater", "sapphire",
      "malfy", "roku", "bulldog", "mare gin", "monkey 47", "the botanist", "engine",
      "portofino", "bombay sapphire",
    ],
  },
  {
    category: "Vodka",
    keywords: [
      "vodka", "absolut", "smirnoff", "eristoff", "grey goose", "belvedere", "ciroc",
      "beluga", "skyy", "stolichnaya", "zubrowka", "russian standard", "khortytsa",
      "keglevich", "moskovskaya",
    ],
  },
];

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // togli accenti (diacritici combinanti)
    .replace(/[^a-z0-9 ]/g, " ") // punteggiatura/simboli → spazio
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Categoria canonica inferita dal nome prodotto, o null se nessuna regola combacia.
 * Match per parola intera (word boundary) così "gin" non scatta su "ginger" e "rum"
 * non scatta su "rumore".
 */
export function inferBeverageCategory(name: string): BeverageCategory | null {
  const n = normalize(name);
  if (!n) return null;
  for (const rule of BEVERAGE_RULES) {
    for (const kw of rule.keywords) {
      const re = new RegExp(`\\b${escapeRegExp(normalize(kw))}\\b`);
      if (re.test(n)) return rule.category;
    }
  }
  return null;
}
