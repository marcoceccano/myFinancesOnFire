#!/usr/bin/env python3
"""Converte le composizioni degli ETF (JSON raccolto dai siti degli emittenti) nel blocco dati T.LT di src/js/16-lookthrough.js.
Uso: python3 strumenti/etf-lt.py strumenti/etf-composizioni-AAAA-MM-GG.json   (poi: node tests/tutti.js)
Struttura del JSON: {"collected", "etfs": {TICKER: {name, isin, kind: equity|bond, asOf, source, holdings: [[ticker, peso%]], sectors: {settore GICS: %}} oppure {same, isin}},
"companies": {ticker: {name, sector, industry}}, "aliases": {ticker: ticker}}. Settori e industrie GICS in inglese (74 industrie, marzo 2023)."""
import json, os, re, sys
from urllib.parse import urlparse
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else None
APP = os.path.join(ROOT, "src", "js", "16-lookthrough.js")
if not SRC: sys.exit(__doc__)
SEC = {  # codice: (inglese GICS, italiano, tedesco, colore)
 "IT": ("Information Technology", "Tecnologia", "Informationstechnologie", "#2F5D46"),
 "CS": ("Communication Services", "Servizi di comunicazione", "Kommunikationsdienste", "#4F7C8A"),
 "CD": ("Consumer Discretionary", "Beni voluttuari", "Zyklische Konsumgüter", "#C4623F"),
 "CST": ("Consumer Staples", "Beni di prima necessità", "Basiskonsumgüter", "#8DB596"),
 "HC": ("Health Care", "Salute", "Gesundheitswesen", "#B5739D"),
 "FIN": ("Financials", "Finanza", "Finanzwesen", "#D99A2B"),
 "IND": ("Industrials", "Industria", "Industrie", "#5C6B8A"),
 "EN": ("Energy", "Energia", "Energie", "#9C7A4D"),
 "MAT": ("Materials", "Materiali", "Grundstoffe", "#7A4E6D"),
 "UT": ("Utilities", "Servizi di pubblica utilità", "Versorger", "#7FA87A"),
 "RE": ("Real Estate", "Immobiliare", "Immobilien", "#C9A24A"),
}
IND = [  # (codice, settore, inglese GICS, italiano, tedesco)
 ("eneq", "EN", "Energy Equipment & Services", "Attrezzature e servizi per l'energia", "Energieausrüstung und -dienste"),
 ("oil", "EN", "Oil, Gas & Consumable Fuels", "Petrolio, gas e combustibili", "Öl, Gas und Brennstoffe"),
 ("chem", "MAT", "Chemicals", "Chimica", "Chemie"),
 ("cmat", "MAT", "Construction Materials", "Materiali da costruzione", "Baustoffe"),
 ("pack", "MAT", "Containers & Packaging", "Contenitori e imballaggi", "Behälter und Verpackungen"),
 ("mine", "MAT", "Metals & Mining", "Metalli e miniere", "Metalle und Bergbau"),
 ("paper", "MAT", "Paper & Forest Products", "Carta e prodotti forestali", "Papier und Forstprodukte"),
 ("aero", "IND", "Aerospace & Defense", "Aerospazio e difesa", "Luft- und Raumfahrt, Verteidigung"),
 ("bldp", "IND", "Building Products", "Prodotti per l'edilizia", "Bauprodukte"),
 ("ceng", "IND", "Construction & Engineering", "Costruzioni e ingegneria", "Bau und Ingenieurwesen"),
 ("elec", "IND", "Electrical Equipment", "Apparecchiature elettriche", "Elektrische Ausrüstung"),
 ("icong", "IND", "Industrial Conglomerates", "Conglomerati industriali", "Industriekonglomerate"),
 ("mach", "IND", "Machinery", "Macchinari", "Maschinenbau"),
 ("trade", "IND", "Trading Companies & Distributors", "Commercio e distribuzione industriale", "Handelsunternehmen und Händler"),
 ("comsv", "IND", "Commercial Services & Supplies", "Servizi commerciali e forniture", "Gewerbliche Dienste und Bedarf"),
 ("prof", "IND", "Professional Services", "Servizi professionali", "Professionelle Dienstleistungen"),
 ("airf", "IND", "Air Freight & Logistics", "Trasporto aereo merci e logistica", "Luftfracht und Logistik"),
 ("airl", "IND", "Passenger Airlines", "Compagnie aeree", "Fluggesellschaften"),
 ("marine", "IND", "Marine Transportation", "Trasporto marittimo", "Schifffahrt"),
 ("ground", "IND", "Ground Transportation", "Trasporto terrestre", "Landverkehr"),
 ("tinfra", "IND", "Transportation Infrastructure", "Infrastrutture di trasporto", "Verkehrsinfrastruktur"),
 ("autoc", "CD", "Automobile Components", "Componenti per auto", "Autokomponenten"),
 ("auto", "CD", "Automobiles", "Automobili", "Automobile"),
 ("hdur", "CD", "Household Durables", "Beni durevoli per la casa", "Langlebige Haushaltsgüter"),
 ("leis", "CD", "Leisure Products", "Prodotti per il tempo libero", "Freizeitprodukte"),
 ("lux", "CD", "Textiles, Apparel & Luxury Goods", "Tessile, abbigliamento e lusso", "Textilien, Bekleidung und Luxusgüter"),
 ("hotel", "CD", "Hotels, Restaurants & Leisure", "Hotel, ristoranti e svago", "Hotels, Restaurants und Freizeit"),
 ("dcons", "CD", "Diversified Consumer Services", "Servizi ai consumatori", "Verbraucherdienste"),
 ("dist", "CD", "Distributors", "Distributori", "Vertriebsunternehmen"),
 ("bretail", "CD", "Broadline Retail", "Commercio al dettaglio generalista", "Breiter Einzelhandel"),
 ("sretail", "CD", "Specialty Retail", "Commercio al dettaglio specializzato", "Fachhandel"),
 ("sretl", "CST", "Consumer Staples Distribution & Retail", "Grande distribuzione", "Lebensmittel- und Basiskonsumhandel"),
 ("bev", "CST", "Beverages", "Bevande", "Getränke"),
 ("food", "CST", "Food Products", "Prodotti alimentari", "Nahrungsmittel"),
 ("tob", "CST", "Tobacco", "Tabacco", "Tabak"),
 ("hhp", "CST", "Household Products", "Prodotti per la casa", "Haushaltsprodukte"),
 ("pcare", "CST", "Personal Care Products", "Prodotti per la cura della persona", "Körperpflegeprodukte"),
 ("hceq", "HC", "Health Care Equipment & Supplies", "Apparecchiature e forniture mediche", "Medizintechnik und -bedarf"),
 ("hcprov", "HC", "Health Care Providers & Services", "Servizi sanitari", "Gesundheitsdienstleister"),
 ("hctech", "HC", "Health Care Technology", "Tecnologia sanitaria", "Gesundheitstechnologie"),
 ("bio", "HC", "Biotechnology", "Biotecnologie", "Biotechnologie"),
 ("pharma", "HC", "Pharmaceuticals", "Farmaceutica", "Pharma"),
 ("lifesci", "HC", "Life Sciences Tools & Services", "Strumenti per le scienze della vita", "Life-Science-Werkzeuge und -Dienste"),
 ("banks", "FIN", "Banks", "Banche", "Banken"),
 ("finsv", "FIN", "Financial Services", "Servizi finanziari", "Finanzdienstleistungen"),
 ("cfin", "FIN", "Consumer Finance", "Credito al consumo", "Konsumentenkredite"),
 ("capm", "FIN", "Capital Markets", "Mercati dei capitali", "Kapitalmärkte"),
 ("mreit", "FIN", "Mortgage Real Estate Investment Trusts (REITs)", "REIT ipotecari", "Hypotheken-REITs"),
 ("ins", "FIN", "Insurance", "Assicurazioni", "Versicherungen"),
 ("itsv", "IT", "IT Services", "Servizi informatici", "IT-Dienstleistungen"),
 ("soft", "IT", "Software", "Software", "Software"),
 ("comeq", "IT", "Communications Equipment", "Apparecchiature per comunicazioni", "Kommunikationsausrüstung"),
 ("hw", "IT", "Technology Hardware, Storage & Peripherals", "Hardware, archiviazione e periferiche", "Hardware, Speicher und Peripherie"),
 ("eleq", "IT", "Electronic Equipment, Instruments & Components", "Componenti e strumenti elettronici", "Elektronische Geräte und Komponenten"),
 ("semi", "IT", "Semiconductors & Semiconductor Equipment", "Semiconduttori", "Halbleiter"),
 ("tel", "CS", "Diversified Telecommunication Services", "Telecomunicazioni", "Telekommunikation"),
 ("wless", "CS", "Wireless Telecommunication Services", "Telefonia mobile", "Mobilfunk"),
 ("media", "CS", "Media", "Media", "Medien"),
 ("ent", "CS", "Entertainment", "Intrattenimento", "Unterhaltung"),
 ("imedia", "CS", "Interactive Media & Services", "Media e servizi interattivi", "Interaktive Medien und Dienste"),
 ("eutil", "UT", "Electric Utilities", "Elettricità", "Stromversorger"),
 ("gutil", "UT", "Gas Utilities", "Gas", "Gasversorger"),
 ("mutil", "UT", "Multi-Utilities", "Multiutility", "Multi-Versorger"),
 ("wutil", "UT", "Water Utilities", "Acqua", "Wasserversorger"),
 ("ipp", "UT", "Independent Power and Renewable Electricity Producers", "Produttori indipendenti e rinnovabili", "Unabhängige und erneuerbare Stromerzeuger"),
 ("dreit", "RE", "Diversified REITs", "REIT diversificati", "Diversifizierte REITs"),
 ("ireit", "RE", "Industrial REITs", "REIT industriali", "Industrie-REITs"),
 ("hreit", "RE", "Hotel & Resort REITs", "REIT alberghieri", "Hotel-REITs"),
 ("oreit", "RE", "Office REITs", "REIT di uffici", "Büro-REITs"),
 ("hcreit", "RE", "Health Care REITs", "REIT sanitari", "Gesundheits-REITs"),
 ("rreit", "RE", "Residential REITs", "REIT residenziali", "Wohn-REITs"),
 ("rtreit", "RE", "Retail REITs", "REIT commerciali", "Einzelhandels-REITs"),
 ("sreit", "RE", "Specialized REITs", "REIT specializzati", "Spezial-REITs"),
 ("redev", "RE", "Real Estate Management & Development", "Gestione e sviluppo immobiliare", "Immobilienverwaltung und -entwicklung"),
]
key = lambda s: re.sub(r"[^a-z]", "", s.lower().replace("&", "and"))
SEC_BY = {key(v[0]): k for k, v in SEC.items()}
IND_BY = {key(x[2]): x for x in IND}
EXTRA_IND = {key("Semiconductors"): IND_BY[key("Semiconductors & Semiconductor Equipment")], key("Mortgage REITs"): IND_BY[key("Mortgage Real Estate Investment Trusts (REITs)")],
  key("Independent Power & Renewable Electricity Producers"): IND_BY[key("Independent Power and Renewable Electricity Producers")], key("Consumer Staples Merchandise Retail"): IND_BY[key("Consumer Staples Distribution & Retail")]}
IND_BY.update(EXTRA_IND)
d = json.load(open(SRC, encoding="utf-8"))
warn = []
def sec_code(name):
    c = SEC_BY.get(key(name or ""))
    if not c: warn.append("settore sconosciuto: " + str(name))
    return c
def ind_code(name, sec):
    x = IND_BY.get(key(name or ""))
    if not x: warn.append("industria sconosciuta: " + str(name)); return None
    if sec and x[1] != sec: warn.append(f"industria {name} di settore {x[1]} ma azienda in {sec}")
    return x[0]
co = {}
for t, c in d["companies"].items():
    sc = sec_code(c.get("sector"))
    co[t] = [c.get("name") or t, sc, ind_code(c.get("industry"), sc)]
# azioni comuni tenute anche direttamente: se mancano nelle composizioni, si aggiungono
DIRECT = {"MSFT": ["Microsoft", "IT", "soft"], "NVDA": ["NVIDIA", "IT", "semi"], "TSM": ["Taiwan Semiconductor Manufacturing", "IT", "semi"],
          "ARM": ["Arm Holdings", "IT", "semi"], "ASML": ["ASML Holding", "IT", "semi"]}
for t, v in DIRECT.items():
    if t not in co: co[t] = v; warn.append("aggiunta azione diretta mancante: " + t)
etfs = {}
host = lambda u: (urlparse(u).hostname or "").replace("www.", "") if u else ""
for k, e in d["etfs"].items():
    if e.get("same"):
        etfs[k] = {"same": e["same"], "isin": e.get("isin")}; continue
    if e.get("kind") == "bond":
        etfs[k] = {"n": e.get("name"), "isin": e.get("isin"), "bond": 1, "d": e.get("asOf"), "src": host(e.get("source")), "h": []}; continue
    s = {}
    for sn, w in (e.get("sectors") or {}).items():
        c = sec_code(sn)
        if c: s[c] = round(s.get(c, 0) + float(w), 2)
    h = [[t, round(float(w), 2)] for t, w in e.get("holdings") or []]
    etfs[k] = {"n": e.get("name"), "isin": e.get("isin"), "d": e.get("asOf"), "src": host(e.get("source")), "h": h, "s": s}
# ETF UCITS e quotazioni gemelle che seguono lo stesso indice (se l'indice c'e')
TWINS = {"SP500": ["VOO", "SPY", "IVV", "CSPX", "SPYL", "VUSA", "SXR8", "CSSPX", "SPXS", "IUSA"], "FTSEAW": ["VWCE", "VWRL", "VWRA", "VWRD"], "QQQ": ["QQQM", "EQQQ", "CNDX", "EQQQ", "SXRV"]}
for base, tw in TWINS.items():
    if base in etfs:
        for t in tw:
            if t not in etfs: etfs[t] = {"same": base, "isin": None}
alias = dict(d.get("aliases") or {})
alias = {k.upper(): v.upper() for k, v in alias.items() if k.upper() != v.upper()}
missing = sorted({t for e in etfs.values() for t, w in e.get("h", []) if alias.get(t, t) not in co})
if missing: warn.append("aziende senza dati: " + ", ".join(missing))
used_ind = {c[2] for c in co.values() if c[2]}
ind = {x[0]: [x[3], x[2], x[4], x[1]] for x in IND if x[0] in used_ind or True}
sec = {k: [v[1], v[0], v[2], v[3]] for k, v in SEC.items()}
dates = sorted(e["d"] for e in etfs.values() if e.get("d"))
LT = {"asOf": dates[-1] if dates else None, "etfs": etfs, "co": co, "alias": alias, "sec": sec, "ind": ind}
js = "T.LT = " + json.dumps(LT, ensure_ascii=False, separators=(",", ":")) + ";"
app = open(APP, encoding="utf-8").read()
a, b = app.index("/*LT-DATA*/") + len("/*LT-DATA*/"), app.index("/*LT-END*/")
app = app[:a] + "\n/* composizioni raccolte il " + d.get("collected", "") + " (ETF: " + ", ".join(k for k, e in etfs.items() if not e.get("same")) + ") */\n" + js + "\n" + app[b:]
open(APP, "w", encoding="utf-8").write(app)
print("ETF", len(etfs), "aziende", len(co), "alias", len(alias), "byte", len(js))
for k, e in etfs.items():
    if not e.get("same"): print(f"  {k:7} {e.get('d')} n={len(e.get('h', []))} somma={round(sum(w for _, w in e.get('h', [])), 1)} settori={round(sum((e.get('s') or {}).values()), 1)} {e.get('src')}")
print("\n".join(sorted(set(warn))) or "nessun avviso")
