# Genera portal/en/index.html (la portada en inglés) desde plantilla.html y la
# lista de proyectos de abajo. Uso, desde la raíz: python scripts/en/generar.py
from pathlib import Path
RAIZ = Path(__file__).resolve().parents[2]
A=lambda n:f"https://{n}-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io"
P=[
 ("TaskFlow","Team management",A("taskflow")+"/",A("taskflow")+"/api/health","../taskflow/",
  "A Kanban board for teams with owner, editor and viewer roles checked by the API. Cards are reordered inside a PostgreSQL transaction so two people dragging at once never corrupt the order. Visitors get a private, editable copy. The API has 96% test coverage.","React · Express · Prisma · PostgreSQL"),
 ("ReservaYa","Bookings",A("reservaya")+"/",A("reservaya")+"/api/health","../reservaya/",
  "Online booking with prices that change by time slot. A database constraint makes it impossible for two people to take the same slot, and times are handled in Chile's time zone. Try both the owner's and the player's side in a private venue, no account needed. 97% backend coverage with pytest.","React · FastAPI · SQLAlchemy · PostgreSQL"),
 ("Sellito","Customer loyalty","https://sellito.gervasio.sbs/demo",None,"../casos/sellito/",
  "A barbershop's stamp card, on the customer's phone. Scanning the QR code only creates a request; the stamp exists once the owner approves it. The demo shows both phones side by side with a made-up shop just for you. The code is private.","JavaScript · Cloudflare Workers · D1 · Web Push"),
 ("TiendaNova","E-commerce",A("tiendanova")+"/",A("tiendanova")+"/health","../tiendanova/",
  "An online store with an idempotent checkout: a double click on “pay” charges once. Stock is taken in the same transaction as the order, and purchase flows are tested end to end with Playwright. The owner panel has a public demo.","Next.js · Auth.js · Prisma · PostgreSQL"),
 ("BodegaNet","Inventory · .NET",A("bodeganet")+"/",A("bodeganet")+"/health","../bodeganet/",
  "Multi-warehouse inventory with a valued stock ledger. Stock never goes negative: optimistic concurrency with retries, proven by a test that fires 10 simultaneous withdrawals at 10 units. Each visitor gets a private copy to try all three roles.","C# · ASP.NET Core · EF Core · PostgreSQL"),
 ("Rentacar","Car rental and sales",A("flota")+"/",A("flota")+"/salud","../casos/flota/",
  "Customers find a car, get a quote for their dates, pay (simulated) and download a receipt; the company publishes cars, handles orders and deliveries, and keeps the fleet in order. Built entirely by me on Node.js 24 with its built-in SQLite. Each visitor gets a private copy with sample data, one admin and two customer accounts.","Node.js 24 · SQLite · Three.js · Docker"),
 ("Modernizador","Legacy migration · .NET",A("modernizador")+"/",A("modernizador")+"/health","../casos/modernizador/",
  "Moves the instalment calculation of an open-source Windows loan system to .NET 10 and proves, instalment by instalment, that both give the same result. The old program recorded 2,232 loans as the reference, with zero tolerance.","C# · .NET 10 · ASP.NET Core · .NET Framework 4.0"),
 ("Snake","Game",A("snake")+"/",A("snake")+"/api/health",None,
  "The classic game with an honest leaderboard: the browser sends the whole game, not the score, and the server replays it with the same engine before saving it. Anyone can watch the replays. Installable on a phone.","React · TypeScript · Express · Prisma"),
 ("Interrogatorio","Deduction game",A("interrogatorio")+"/",A("interrogatorio")+"/health","../interrogatorio/",
  "A detective game where each case is generated on the server, always has exactly one solution, and the API only reveals what the player has already discovered. 319 backend tests.","React · FastAPI · SQLAlchemy"),
 ("DataLab","Tool",A("labs")+"/datalab",A("labs")+"/health","../laboratorio.html",
  "Cleans CSV and Excel files and shows the quality of every column. Each visitor gets an isolated session that is deleted after 24 hours.","FastAPI · Python"),
 ("DocFlow","Tool",A("labs")+"/docflow",A("labs")+"/health","../laboratorio.html",
  "Extracts data from fictional invoices in text, PDF or scanned images (OCR). Nothing is approved without human review.","FastAPI · Python · OCR"),
 ("CloudOps","Tool",A("labs")+"/cloudops",A("labs")+"/health","../laboratorio.html",
  "Checks whether the portfolio's apps respond and how long they take, with incidents and alerts per service.","FastAPI · Python"),
 ("Cuadra","Windows program","../cuadra/",None,"../casos/cuadra/",
  "Puts a small shop's bank statement next to its sales and invoices, matches whatever has a single explanation and shows what is still missing. Works offline. Try it here with a made-up café; the code is private.","C# · .NET 10 · WPF · SQLite"),
 ("Sereno","Personal tool","../sereno/",None,"../casos/sereno/",
  "The private panel I use to watch over this portfolio: which app is up, asleep or failing. An agent investigates failures and waits for my approval before publishing a fix. The guest tour measures the real apps live; personal data is made up.","Node.js 24 · SQLite · JavaScript"),
 ("Job agent","Personal tool","../empleo/",None,"../casos/empleo/",
  "Reads job ads, explains which ones fit and prepares each application. Nothing goes out until the person reads and approves that exact text. The demo follows a fictional designer.","Python · SQLite · JavaScript"),
 ("AI lab","Lab","../laboratorio-ia/",None,None,
  "Five families of algorithms on fictional data: warehouse and delivery routes, search, sorting, bookings, a knapsack budget and tic-tac-toe against minimax or Monte Carlo. Runs entirely in your browser.","JavaScript · Canvas"),
]
NUEVA=' target="_blank" rel="noopener noreferrer"'
cards=[]
for n,t,url,sal,ficha,txt,stack in P:
    det=f'<a href="{ficha}" hreflang="es">Details (Spanish)</a>' if ficha else ""
    abrir=(f'<a href="{url}" target="_blank" rel="noopener noreferrer" data-salud="{sal}">Open the app <span class="estado" data-estado></span></a>' if sal
           else f'<a href="{url}"{NUEVA if url.startswith("http") else ""} hreflang="es">{"Open the lab" if n=="AI lab" else "Try the demo"} (Spanish)</a>')
    cards.append(f'''          <article class="en-proyecto" id="{n.lower().replace(' ', '-')}">
            <p class="trabajo-tipo">{t}</p>
            <h3>{n}</h3>
            <p>{txt}</p>
            <p class="en-stack">{stack}</p>
            <p class="en-links">{abrir}{det}</p>
          </article>''')
cards="\n".join(cards)
html=open(RAIZ/'scripts'/'en'/'plantilla.html',encoding='utf-8').read().replace('@@PROYECTOS@@',cards)
open(RAIZ/'portal'/'en'/'index.html','w',encoding='utf-8').write(html)
print("ok", len(P))
