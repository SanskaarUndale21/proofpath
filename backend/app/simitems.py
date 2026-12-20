"""Job simulations for the Sandbox: realistic day-one work tasks, scored right/wrong like any item,
so they plug into Rasch and become performance evidence (not recall). Owner: P3.

Kinds reuse what the apps already render:
- spot     : a work table (bank statement, firewall rules, lab report...), tap the one row that is wrong
- parsons  : put the steps of a real procedure in order (incident response, PPE, KYC, legal notice)
- numeric  : dose maths with fresh numbers, registered through fielditems.num (tolerance checked)

Every serve draws fresh rows / numbers / line ids, so answers cannot be shared.
All people, companies and domains are fictional. Healthcare items are training simulations,
not medical advice. Difficulties (b) are EXPERT SET, like labs.py; recalibrate on real responses.
"""
from . import fielditems
from .fielditems import EXACT, fmt, num

NAMES = ["Asha", "Ravi", "Meena", "Imran", "Kavya", "Suresh", "Fatima", "Arjun", "Divya", "Manoj", "Neha", "Karthik"]
PARTIES = ["Sri Durga Traders", "Hubli Power", "Kaveri Stores", "Swift Couriers", "Rao and Sons", "Ganesh Electricals",
           "Shanti Medicals", "Nandi Printers"]


def _swap_digits(n, rng):
    s = str(n)
    for _ in range(10):
        i = rng.randrange(len(s) - 1)
        if s[i] != s[i + 1]:
            return int(s[:i] + s[i + 1] + s[i] + s[i + 2:])
    return n + rng.choice([90, 900])


# ---------------------------------------------------------------- spot generators
def _recon(rng):
    rows = []
    for d, party in zip(sorted(rng.sample(range(1, 29), 6)), rng.sample(PARTIES, 6)):
        amt = rng.randint(12, 980) * 10 + rng.choice([0, 5])
        rows.append([f"{d:02d}-03", party, amt, amt])
    bad = rng.randrange(6)
    rows[bad][3] = _swap_digits(rows[bad][2], rng)
    return ["Date", "Party", "Cash book (Rs)", "Bank (Rs)"], [[r[0], r[1], f"{r[2]:,}", f"{r[3]:,}"] for r in rows], bad


GOODS = [("Printer paper", 5), ("Office chairs", 18), ("Rice 25 kg", 5), ("Laptop", 18), ("Mobile phone", 18),
         ("Ceiling fan", 18), ("Air conditioner", 28), ("Ayurvedic medicine", 12), ("Packaged butter", 12), ("Notebooks", 12)]


def _gst(rng):
    rows = []
    for item, rate in rng.sample(GOODS, 5):
        taxable = rng.randint(8, 240) * 50
        rows.append([item, taxable, rate, taxable * rate // 100])
    bad = rng.randrange(5)
    wrong = rng.choice([r for r in (5, 12, 18, 28) if r != rows[bad][2]])
    rows[bad][3] = rows[bad][1] * wrong // 100
    return (["Item", "Taxable value (Rs)", "GST rate", "GST charged (Rs)"],
            [[r[0], f"{r[1]:,}", f"{r[2]}%", f"{r[3]:,}"] for r in rows], bad)


def _balance(rng):
    rows = []
    for y in range(2022, 2027):
        liab, eq = rng.randint(20, 90) * 1000, rng.randint(30, 120) * 1000
        rows.append([str(y), liab + eq, liab, eq])
    bad = rng.randrange(5)
    rows[bad][1] += rng.choice([-1, 1]) * rng.choice([2000, 5000, 9000])
    return (["Year", "Assets (Rs)", "Liabilities (Rs)", "Equity (Rs)"],
            [[r[0], f"{r[1]:,}", f"{r[2]:,}", f"{r[3]:,}"] for r in rows], bad)


MAIL = [("Kaveri Bank", "Your statement is ready", "kaveribank.in/statements", "netbanking.kaveribank.in/statements"),
        ("Hubli Power", "Electricity bill for March", "hublipower.in/pay", "www.hublipower.in/pay"),
        ("HR team", "Holiday list 2027", "intranet.acme-demo.in/holidays", "intranet.acme-demo.in/holidays"),
        ("Swift Couriers", "Your parcel is out for delivery", "swiftcouriers.in/track", "swiftcouriers.in/track/88231"),
        ("ShopKart", "Order delivered: rate us", "shopkart.in/orders", "www.shopkart.in/orders"),
        ("IT helpdesk", "Laptop update this Friday", "helpdesk.acme-demo.in", "helpdesk.acme-demo.in/updates")]
FAKE = [("Kaveri Bank", "URGENT: account blocked, verify in 2 hours", "kaveribank.in/verify", "kaveribank-in.verify-account.co/login"),
        ("IT helpdesk", "Password expires today, keep it now", "acme-demo.in/password", "acme-demo.password-reset.top/keep"),
        ("Swift Couriers", "Delivery failed, pay Rs 25 to reschedule", "swiftcouriers.in/pay", "swiftcouriers-in.delivery-fee.xyz/pay"),
        ("HR team", "Salary revision letter attached", "intranet.acme-demo.in/letter", "acme-demo-in.docs-share.click/salary")]


def _phish(rng):
    good = rng.sample(MAIL, 4)
    fake = rng.choice([f for f in FAKE if f[0] not in {g[0] for g in good}] or FAKE)
    rows = good + [fake]
    rng.shuffle(rows)
    return ["From", "Subject", "Link text shown", "Link really opens"], [list(r) for r in rows], rows.index(fake)


def _ip(rng):
    return f"{rng.choice([49, 103, 117, 182, 203])}.{rng.randint(1, 254)}.{rng.randint(1, 254)}.{rng.randint(1, 254)}"


def _bruteforce(rng):
    rows = [[_ip(rng), rng.randint(0, 4), rng.randint(1, 6), rng.choice(NAMES).lower()] for _ in range(6)]
    bad = rng.randrange(6)
    rows[bad][1], rows[bad][2], rows[bad][3] = rng.randint(35, 90), 1, "admin"
    return ["Source IP", "Failed logins (10 min)", "Successful logins", "Last user tried"], [[str(c) for c in r] for r in rows], bad


SAFE_RULES = [("443", "HTTPS website", "Internet"), ("80", "HTTP, redirects to HTTPS", "Internet"),
              ("22", "SSH admin", "Office VPN only"), ("3306", "MySQL database", "App server only"),
              ("3389", "Remote desktop", "Office VPN only"), ("53", "DNS", "Internal network"),
              ("25", "Mail relay", "Mail server only")]
RISKY = [("3389", "Remote desktop", "Internet (0.0.0.0/0)"), ("3306", "MySQL database", "Internet (0.0.0.0/0)"),
         ("22", "SSH admin", "Internet (0.0.0.0/0)")]


def _firewall(rng):
    bad_rule = rng.choice(RISKY)
    safe = [r for r in SAFE_RULES if r[0] != bad_rule[0]]
    rows = rng.sample(safe, 4) + [bad_rule]
    rng.shuffle(rows)
    return (["Rule", "Port", "Service", "Allowed from"],
            [[f"R{i + 1}", *r] for i, r in enumerate(rows)], rows.index(bad_rule))


JOBS = [("Accountant", "Tally, Payroll viewer"), ("Sales executive", "CRM"), ("HR executive", "HR portal, Payroll viewer"),
        ("Developer", "Code repository, Test server"), ("IT admin", "Admin console, Firewall"), ("Support agent", "Ticketing tool, CRM"),
        ("Designer", "Design tool, Shared drive")]
BAD_ACCESS = [("Marketing intern", "Payroll admin, Shared drive"), ("Sales executive (left on 03-03)", "CRM (still active)"),
              ("Support agent", "Admin console, Firewall, Ticketing tool"), ("Designer", "Database admin, Design tool")]


def _access(rng):
    people = rng.sample(NAMES, 6)
    rows = [[p, *job] for p, job in zip(people[:5], rng.sample(JOBS, 5))]
    bad = rng.randrange(6)
    rows.insert(bad, [people[5], *rng.choice(BAD_ACCESS)])
    return ["User", "Job", "Access"], rows, bad


LABS = [("Haemoglobin", 12.0, 15.5, "g/dL", 1), ("Fasting glucose", 70, 99, "mg/dL", 0), ("Sodium", 135, 145, "mmol/L", 0),
        ("Potassium", 3.5, 5.0, "mmol/L", 1), ("Creatinine", 0.6, 1.1, "mg/dL", 1), ("WBC", 4.0, 11.0, "x10^3/uL", 1),
        ("Platelets", 150, 400, "x10^3/uL", 0)]


def _labreport(rng):
    tests = rng.sample(LABS, 6)
    bad = rng.randrange(6)
    rows = []
    for i, (name, lo, hi, unit, dp) in enumerate(tests):
        span = hi - lo
        if i == bad:
            v = hi + span * rng.uniform(0.15, 0.6) if rng.random() < 0.5 else lo - span * rng.uniform(0.15, 0.4)
        else:
            v = lo + span * rng.uniform(0.15, 0.85)
        val = f"{v:.{dp}f}"
        rows.append([name, f"{val} {unit}", f"{fmt(lo, dp)} to {fmt(hi, dp)}"])
    return ["Test", "Result", "Normal range"], rows, bad


def _triage(rng):
    rows = []
    for p in rng.sample(NAMES, 5):
        rows.append([p, f"{rng.uniform(36.5, 38.0):.1f}", str(rng.randint(66, 98)),
                     f"{rng.randint(108, 132)}/{rng.randint(70, 85)}", str(rng.randint(96, 99))])
    bad = rng.randrange(5)
    rows[bad][2], rows[bad][4] = str(rng.randint(112, 128)), str(rng.randint(85, 89))
    return ["Patient", "Temp (C)", "Pulse (/min)", "BP (mmHg)", "SpO2 (%)"], rows, bad


CODES = [("Type 2 diabetes, no complications", "E11.9"), ("Essential hypertension", "I10"),
         ("Acute upper respiratory infection", "J06.9"), ("Urinary tract infection, site not specified", "N39.0"),
         ("Low back pain", "M54.5"), ("Iron deficiency anaemia, unspecified", "D50.9"), ("Acute bronchitis, unspecified", "J20.9")]


def _coding(rng):
    pairs = rng.sample(CODES, 5)
    rows = [[f"P-{rng.randint(1000, 9999)}", d, c] for d, c in pairs]
    bad = rng.randrange(5)
    rows[bad][2] = rng.choice([c for _, c in CODES if c != pairs[bad][1]])
    return ["Patient", "Doctor's diagnosis", "Code entered"], rows, bad


AGREE_OK = [("Rent a shop for 11 months", "Ravi (34) and Meena (41)", "Rs 15,000 a month", "Run a tailoring shop"),
            ("Sell a used scooter", "Imran (28) and Suresh (45)", "Rs 32,000", "Personal use"),
            ("Build a website", "Kavya Designs and Rao and Sons", "Rs 60,000", "Online catalogue"),
            ("Supply rice for a year", "Kaveri Stores and Nandi Hotel", "Rs 40 per kg", "Hotel kitchen"),
            ("Repair office wiring", "Ganesh Electricals and Acme Demo Ltd", "Rs 18,000", "Office safety")]
AGREE_BAD = [("Buy a laptop on instalments", "Arjun (16) and Swift Mobiles", "Rs 4,000 a month", "Study"),
             ("Pay to fix a government tender", "Divya (39) and Manoj (44)", "Rs 2,00,000", "Win the tender by bribing an officer"),
             ("Sell a phone", "Neha (15) and Karthik (30)", "Rs 9,000", "Personal use")]


def _contract(rng):
    rows = [list(r) for r in rng.sample(AGREE_OK, 4)]
    bad = rng.randrange(5)
    rows.insert(bad, list(rng.choice(AGREE_BAD)))
    return ["Agreement", "Parties (age)", "Payment", "Purpose"], rows, bad


# id -> (skill, b, title, head, generator)
SPOT = {
    "SIMF01": ("S57", 0.3, "Bank reconciliation", "Month end: cash book against the bank statement. One entry does not match. Tap it.", _recon),
    "SIMF02": ("S60", 0.6, "GST invoice check", "GST charged = taxable value x GST rate. One line is wrong. Tap it.", _gst),
    "SIMF04": ("S58", 0.9, "Balance sheet check", "Assets must equal Liabilities + Equity. One year does not balance. Tap it.", _balance),
    "SIMC01": ("S68", -0.3, "Phishing triage", "Five emails reported by staff today. One is phishing. Tap it.", _phish),
    "SIMC02": ("S69", 0.4, "Login log review", "Login report for the last 10 minutes. Tap the IP you would escalate first.", _bruteforce),
    "SIMC03": ("S67", 0.6, "Firewall rule audit", "Office firewall rules. One rule exposes the company to attack. Tap it.", _firewall),
    "SIMC04": ("S70", 0.9, "Access review", "Quarterly access review. One account breaks least privilege or should not exist. Tap it.", _access),
    "SIMH01": ("S73", 0.0, "Lab report check", "Lab report for an adult woman. One result is outside its normal range. Tap it.", _labreport),
    "SIMH02": ("S73", 0.8, "Waiting room triage", "Five patients are waiting. Tap the one who should be seen first.", _triage),
    "SIMH04": ("S76", 0.6, "Coding audit", "Coding audit before claims go out. One code does not match the doctor's diagnosis. Tap it.", _coding),
    "SIML01": ("S62", 0.4, "Contract validity", "Under the Indian Contract Act, one of these agreements is void. Tap it.", _contract),
}

PARSONS = {
    "SIMF03": ("S61", 0.2, "Open a bank account (KYC)", "A new customer wants a savings account. Put the KYC steps in order.",
               ["Collect identity and address documents", "Check the originals and keep self-attested copies",
                "Verify PAN and details against the official database", "Assign the customer a risk category",
                "Open the account and record the date for the next KYC update"]),
    "SIMC05": ("S71", 0.5, "Respond to an infected laptop", "A laptop is infected with malware. Put the response steps in order.",
               ["Confirm the alert is real and note the time", "Isolate the laptop from the network",
                "Reset the user's password and sign out all sessions", "Remove the malware and close the way in",
                "Restore normal work and keep watching", "Write up what happened and what to improve"]),
    "SIMH03": ("S75", 0.3, "Put on PPE", "You are entering an isolation room. Put the PPE steps in order.",
               ["Clean your hands", "Put on the gown", "Put on the mask", "Put on goggles or a face shield",
                "Put on gloves over the gown cuffs"]),
    "SIML02": ("S64", 0.5, "Draft a legal notice", "Put the parts of a legal notice for unpaid dues in order.",
               ["Name and address of the sender and the recipient", "Facts, in date order",
                "The contract term or legal right that was broken", "The demand, with a clear time to comply",
                "What will follow if the demand is not met", "Signature, place and date"]),
}

# ---------------------------------------------------------------- numeric: dose maths (fresh numbers)
# ---------------------------------------------------------------- drag and drop: sort cards into buckets
# Each generator returns [(card text, bucket index)]. Every serve samples fresh cards and amounts.
PHISH = [
    "support@paytm-kyc-update.in: 'Your KYC expires today. Click this link to avoid an account block.'",
    "hr@yourcornpany.co: 'Salary revision attached: Revision.pdf.exe'",
    "it-desk@outlook-help.net: 'Your mailbox is full. Re-enter your password here to keep receiving mail.'",
    "ceo.kumar.office@gmail.com: 'I am in a meeting. Buy 5 gift cards urgently and send me the codes.'",
    "courier@swift-c0uriers.com: 'Parcel on hold. Pay a Rs 25 customs fee at this link within 2 hours.'",
    "SMS from an unknown number: 'Rs 12,000 debited from your account. Not you? Call this number now.'",
]
SAFE = [
    "noreply@yourcompany.co (IT): 'Planned maintenance on Saturday 10 pm. No action needed.'",
    "priya@yourcompany.co: 'Minutes from today's standup attached (minutes.docx).' You were in that meeting.",
    "payroll@yourcompany.co: 'March payslip is on the HR portal. Open it from your usual bookmark.'",
    "Your manager's calendar invite for the weekly review, at the same time as always.",
    "alerts@yourbank.co.in: 'Your statement is ready in the app. We never ask for your PIN or OTP.'",
]


def _phish_sort(rng):
    k = rng.choice([2, 3, 4])
    return [(t, 0) for t in rng.sample(PHISH, k)] + [(t, 1) for t in rng.sample(SAFE, 6 - k)]


LEDGER = [
    ["Cash in hand Rs {}", "Delivery van bought for Rs {}", "Money customers still owe us (debtors) Rs {}", "Stock of goods in the shop Rs {}"],
    ["Bank loan taken Rs {}", "Amount we owe suppliers (creditors) Rs {}", "GST collected, not yet paid to the government Rs {}"],
    ["Sales for the month Rs {}", "Interest received on a fixed deposit Rs {}", "Commission earned on a sale Rs {}"],
    ["Shop rent paid Rs {}", "Staff salaries for the month Rs {}", "Electricity bill paid Rs {}"],
]


def _ledger(rng):
    picks = [(rng.choice(LEDGER[b]), b) for b in range(4)]
    rest = [(t, b) for b in range(4) for t in LEDGER[b] if (t, b) not in picks]
    picks += rng.sample(rest, 2)
    return [(t.format(f"{rng.randint(12, 900) * 100:,}"), b) for t, b in picks]


# reference ranges as a lab report prints them (adult). Training simulation, not medical advice.
LABS = [("Haemoglobin (woman)", 12.0, 15.5, "g/dL", 1), ("Fasting glucose", 70, 99, "mg/dL", 0), ("Sodium", 135, 145, "mmol/L", 0),
        ("Potassium", 3.5, 5.0, "mmol/L", 1), ("Platelets", 150, 450, "x10^3/uL", 0), ("WBC", 4.0, 11.0, "x10^3/uL", 1),
        ("Resting pulse", 60, 100, "per min", 0), ("Temperature", 36.1, 37.2, "deg C", 1)]


def _labflags(rng):
    out = []
    for name, lo, hi, unit, dp in rng.sample(LABS, 6):
        band = rng.randrange(3)
        span = hi - lo
        v = (lo - span * rng.uniform(0.08, 0.5)) if band == 0 else (hi + span * rng.uniform(0.08, 0.5)) if band == 2 else rng.uniform(lo + span * 0.1, hi - span * 0.1)
        v = round(v, dp) if dp else round(v)
        band = 0 if v < lo else 2 if v > hi else 1  # re-check after rounding
        out.append((f"{name}: {v:g} {unit} (range {lo:g} to {hi:g})", band))
    return out


VOID = ["A 16-year-old signs a loan agreement with a moneylender.",
        "Two friends agree that the loser of a cricket bet pays Rs 5,000.",
        "An employee agrees never to work for any competitor in the city after leaving the job.",
        "A promises to pay B Rs 10,000 if B never marries anyone.",
        "A agrees to pay B Rs 20,000 to damage a rival's shop."]
VALID = ["A shop sells a fridge to a customer for Rs 18,000 paid on delivery.",
         "A tenant signs an 11-month rent agreement with a landlord at a fixed monthly rent.",
         "A person who sells their business with its goodwill agrees not to run the same business in that town for 2 years.",
         "An employee agrees not to work for a competitor while still employed.",
         "A father promises in a registered writing, out of natural love, to give his son a plot of land."]


def _contract_sort(rng):
    k = rng.choice([2, 3, 4])
    return [(t, 1) for t in rng.sample(VOID, k)] + [(t, 0) for t in rng.sample(VALID, 6 - k)]


# iid: (skill, b, title, head, buckets, generator)
SORT = {
    "SIMC06": ("S68", 0.2, "Triage an inbox", "Drag each message into Phishing or Safe.", ["Phishing", "Safe"], _phish_sort),
    "SIMF06": ("S57", 0.1, "Classify ledger entries", "Drag each entry to where it belongs in the books.", ["Asset", "Liability", "Income", "Expense"], _ledger),
    "SIMH06": ("S73", 0.5, "Flag a lab report", "Drag each result into Low, Normal or High. Training simulation only.", ["Low", "Normal", "High"], _labflags),
    "SIML03": ("S62", 0.9, "Valid or void?", "Under the Indian Contract Act, drag each agreement into Valid or Void.", ["Valid", "Void"], _contract_sort),
}


# ---------------------------------------------------------------- slider: set the value
# Each generator returns (given lines, answer). The slider range never gives the answer away.
def _dose(rng):
    conc = rng.choice([(125, 5), (250, 5), (100, 5), (200, 5)])
    v = rng.choice(range(5, 96, 5)) / 10
    want = v * conc[0] / conc[1]
    return f"Ordered: {fmt(want)} mg\nStock: {conc[0]} mg in {conc[1]} mL", v


def _amps(rng):
    p = rng.choice(range(500, 4001, 250))
    return f"Heater rating: {p:,} W\nSupply: 230 V, single phase", round(p / 230, 1)


def _dilute(rng):
    while True:
        c1, c2, v2 = rng.choice([1.0, 2.0, 0.5]), rng.choice([0.05, 0.1, 0.2, 0.25, 0.4]), rng.choice([100, 200, 250, 500])
        v1 = c2 * v2 / c1
        if c2 < c1 and 2 <= v1 <= 100 and abs(v1 * 2 - round(v1 * 2)) < 1e-9:
            return f"Stock solution: {c1:g} M\nYou need: {v2} mL of {c2:g} M", v1


def _breakeven(rng):
    margin, units = rng.choice([15, 20, 25, 40, 50, 60]), rng.choice(range(100, 1901, 10))
    vc = rng.choice([30, 45, 60, 80, 120])
    return f"Fixed costs: Rs {margin * units:,} a month\nSelling price: Rs {vc + margin} a unit\nVariable cost: Rs {vc} a unit", units


# iid: (skill, b, title, head, label, unit, min, max, step, tol [abs, rel], generator, look)
SLIDER = {
    "SIMH05": ("S74", 0.4, "Draw up a dose", "Set the syringe to the volume you would give. Training simulation only.", "Volume to give", "mL", 0, 10, 0.1, (0.05, 0), _dose, "syringe"),
    "SIMEE1": ("S39", 0.5, "Find the current", "How much current does this heater draw? Set it on the meter.", "Current", "A", 0, 20, 0.1, (0.1, 0), _amps, "meter"),
    "SIMCH1": ("S47", 0.7, "Make a dilution", "How much stock do you measure out? Set the volume.", "Stock to measure", "mL", 0, 100, 0.5, (0.25, 0), _dilute, "cylinder"),
    "SIMF05": ("S57", 0.6, "Find break-even", "How many units a month must the shop sell to break even?", "Units a month", "units", 0, 2000, 10, (5, 0), _breakeven, "meter"),
}


def tolerance(iid):
    return list(SLIDER[iid][9]) if iid in SLIDER else None


SIM_NUM = {"N7401": "Dose by body weight", "N7402": "Liquid medicine volume", "N7403": "IV fluid rate", "N7404": "IV drip rate"}


@num("N7401", "S74", -0.6, fielditems.H("Dose by body weight: how many mg?", "शरीर के वज़न से खुराक: कितने mg?", "ದೇಹದ ತೂಕದಿಂದ ಡೋಸ್: ಎಷ್ಟು mg?"),
     "Dose (mg) = weight (kg) x dose per kg (mg/kg). Training only.", EXACT)
def _(r):
    w, d = r.randint(8, 40), r.choice([2, 5, 10, 15])
    return f"Weight = {w} kg\nOrdered = {d} mg/kg\nDose = ? (mg)", w * d


@num("N7402", "S74", 0.1, fielditems.H("Liquid medicine: how many mL to give?", "तरल दवा: कितने mL देने हैं?", "ದ್ರವ ಔಷಧಿ: ಎಷ್ಟು mL ನೀಡಬೇಕು?"),
     "Volume = dose wanted / dose in stock x stock volume. Training only.", (0.05, 0.01))
def _(r):
    stock_mg, stock_ml = r.choice([(125, 5), (250, 5), (100, 5), (200, 5)])
    want = stock_mg * r.choice([0.4, 0.6, 0.8, 1.2, 1.6, 2])
    return f"Ordered = {fmt(want)} mg\nStock = {stock_mg} mg in {stock_ml} mL\nGive = ? (mL, 1 decimal)", want / stock_mg * stock_ml


@num("N7403", "S74", 0.7, fielditems.H("IV fluids: what rate in mL per hour?", "IV द्रव: दर कितने mL प्रति घंटा?", "IV ದ್ರವ: ಗಂಟೆಗೆ ಎಷ್ಟು mL?"),
     "Rate (mL/hr) = total volume (mL) / time (hours). Training only.", (0.5, 0.01))
def _(r):
    h = r.choice([4, 6, 8, 10, 12])
    v = h * r.choice([50, 75, 100, 125])
    return f"Volume = {v} mL\nTime = {h} hours\nRate = ? (mL per hour)", v / h


@num("N7404", "S74", 1.2, fielditems.H("IV drip: how many drops per minute?", "IV ड्रिप: प्रति मिनट कितनी बूँदें?", "IV ಡ್ರಿಪ್: ನಿಮಿಷಕ್ಕೆ ಎಷ್ಟು ಹನಿಗಳು?"),
     "Drops/min = volume (mL) x drop factor / time (minutes). Round to a whole drop. Training only.", (0.6, 0.0))
def _(r):
    v, h, df = r.choice([500, 1000]), r.choice([4, 5, 8]), r.choice([15, 20])
    return f"Volume = {v} mL\nTime = {h} hours\nDrop factor = {df} drops per mL\nRate = ? (drops per minute)", v * df / (h * 60)


# ---------------------------------------------------------------- existing interactive labs that are real work tasks
LAB_TITLES = {"X201": "Check a shop invoice", "X202": "Audit a supplier invoice", "X211": "Clean a customer list",
              "X221": "Fix a profit sheet", "X231": "Review unit tests", "X232": "Find the boundary bug in tests",
              "X241": "Spot an outlier in sales", "X301": "Debug a total function", "X302": "Debug a loop",
              "X303": "Debug an early return", "X304": "Debug a max function", "X311": "Fix a customer query",
              "X321": "Fix a broken link"}


def bank():
    out = {}
    for iid, (s, b, *_r) in SPOT.items():
        out[iid] = {"id": iid, "skill_id": s, "type": "spot", "b": b, "prompt": "", "answer": "", "source": "sim"}
    for iid, (s, b, *_r) in PARSONS.items():
        out[iid] = {"id": iid, "skill_id": s, "type": "parsons", "b": b, "prompt": "", "answer": "", "source": "sim"}
    for iid, (s, b, *_r) in SORT.items():
        out[iid] = {"id": iid, "skill_id": s, "type": "sort", "b": b, "prompt": "", "answer": "", "source": "sim"}
    for iid, (s, b, *_r) in SLIDER.items():
        out[iid] = {"id": iid, "skill_id": s, "type": "slider", "b": b, "prompt": "", "answer": "", "source": "sim"}
    return out


def is_own(iid):
    return iid in SPOT or iid in PARSONS or iid in SORT or iid in SLIDER


def is_sim(item):
    """True for items that are job simulations: our own, dose maths, and the interactive labs."""
    iid = item["id"]
    return is_own(iid) or iid in SIM_NUM or item.get("type") in ("spot", "parsons", "bugline")


def title(item):
    iid = item["id"]
    if iid in SPOT:
        return SPOT[iid][2]
    if iid in PARSONS:
        return PARSONS[iid][2]
    if iid in SORT:
        return SORT[iid][2]
    if iid in SLIDER:
        return SLIDER[iid][2]
    if iid in SIM_NUM:
        return SIM_NUM[iid]
    return LAB_TITLES.get(iid) or {"parsons": "Build it in order", "spot": "Spot the error", "bugline": "Find the bug"}.get(item.get("type"), "Task")


def _ids(rng, n):
    """n distinct short random ids, fresh every serve."""
    out = set()
    while len(out) < n:
        out.add(f"{rng.getrandbits(24):06x}")
    return list(out)


def present(item, lang, rng):
    iid = item["id"]
    if iid in SPOT:
        s, b, _t, head, gen = SPOT[iid]
        cols, rows, bad = gen(rng)
        return {"item_id": iid, "skill_id": s, "kind": "spot", "head": head, "columns": cols,
                "rows": [[str(c) for c in r] for r in rows]}, str(bad)
    if iid in SORT:
        s, b, _t, head, buckets, gen = SORT[iid]
        cards = gen(rng)
        rng.shuffle(cards)
        ids = _ids(rng, len(cards))
        key = ",".join(f"{i}:{bk}" for i, (_c, bk) in sorted(zip(ids, cards)))
        return {"item_id": iid, "skill_id": s, "kind": "sort", "head": head, "buckets": buckets,
                "cards": [{"id": i, "text": c} for i, (c, _bk) in zip(ids, cards)]}, key
    if iid in SLIDER:
        s, b, _t, head, label, unit, lo, hi, step, _tol, gen, look = SLIDER[iid]
        given, ans = gen(rng)
        return {"item_id": iid, "skill_id": s, "kind": "slider", "head": head, "given": given, "label": label,
                "unit": unit, "min": lo, "max": hi, "step": step, "look": look}, fmt(ans)
    s, b, _t, head, lines = PARSONS[iid]
    ids = _ids(rng, len(lines))
    order = list(range(len(lines)))
    while order == sorted(order):
        rng.shuffle(order)
    return {"item_id": iid, "skill_id": s, "kind": "parsons", "head": head,
            "lines": [{"id": ids[i], "text": lines[i]} for i in order]}, ",".join(ids)
