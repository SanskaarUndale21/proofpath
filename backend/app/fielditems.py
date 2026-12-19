"""Adaptive items for the extra career fields (ECE, Electrical, Chemical, Maths, AI, Finance, Law).

Two kinds, both reuse existing item kinds so the apps render them unchanged:
- predict_output: a numeric problem. `head` is the short question, `code` holds the given values.
  Every serve draws FRESH numbers from a generator, so answers cannot be shared. The answer is
  computed on the server and checked with a tolerance (see items.check).
- mcq: fixed facts (laws, definitions, safety rules) from content/mcq.json, options shuffled.

Difficulties (Rasch b) are EXPERT SET, spread from about -1.8 (easy) to +1.6 (hard), like the
interactive items in labs.py. Recalibrate with real responses later (irt).
"""
import math
from functools import lru_cache

from . import data

DEFAULT_TOL = (0.01, 0.01)  # (absolute, relative): pass if within either


def fmt(x, places=2):
    """Number text: integers plain, else up to `places` decimals."""
    if abs(x - round(x)) < 1e-9:
        return str(int(round(x)))
    return f"{x:.{places}f}".rstrip("0").rstrip(".")


def H(en, hi, kn=None):
    return {"en": en, "hi": hi, "kn": kn or en}


NUM = {}  # id -> {"skill_id", "b", "head", "gen", "tol", "why"}


def num(iid, skill, b, head, why, tol=DEFAULT_TOL):
    def deco(gen):
        NUM[iid] = {"skill_id": skill, "b": b, "head": head, "gen": gen, "tol": tol, "why": why}
        return gen
    return deco


EXACT = (0.0, 0.0)
R2 = (0.006, 0.005)  # answers asked to 2 decimals (rounding error up to 0.005)


# ======================= S33 Circuit analysis =======================
@num("N3301", "S33", -1.6, H("Ohm's law: find the voltage.", "ओम का नियम: वोल्टेज निकालिए।", "ಓಮ್ ನಿಯಮ: ವೋಲ್ಟೇಜ್ ಕಂಡುಹಿಡಿಯಿರಿ."),
     "V = I x R")
def _(r):
    i, R = r.choice([0.5, 1, 1.5, 2, 2.5, 3]), r.choice([2, 4, 5, 6, 8, 10, 12])
    return f"I = {fmt(i)} A\nR = {R} ohm\nV = ? (volts)", i * R


@num("N3302", "S33", -1.0, H("Ohm's law: find the current.", "ओम का नियम: करंट निकालिए।", "ಓಮ್ ನಿಯಮ: ಕರೆಂಟ್ ಕಂಡುಹಿಡಿಯಿರಿ."),
     "I = V / R", R2)
def _(r):
    V, R = r.choice([5, 9, 12, 24]), r.choice([220, 330, 470, 1000])
    return f"V = {V} V\nR = {R} ohm\nI = ? (mA, 2 decimals)", V / R * 1000


@num("N3303", "S33", -1.2, H("Resistors in series: total resistance?", "सीरीज़ में रेज़िस्टर: कुल रेज़िस्टेंस?", "ಸರಣಿಯಲ್ಲಿ ರೆಸಿಸ್ಟರ್‌ಗಳು: ಒಟ್ಟು ರೆಸಿಸ್ಟೆನ್ಸ್?"),
     "Series: R = R1 + R2 + R3")
def _(r):
    a, b, c = (r.choice([10, 22, 47, 68, 100, 150, 220]) for _ in range(3))
    return f"R1 = {a} ohm\nR2 = {b} ohm\nR3 = {c} ohm (in series)\nR total = ? (ohm)", a + b + c


@num("N3304", "S33", 0.0, H("Two resistors in parallel: total resistance?", "दो रेज़िस्टर पैरेलल में: कुल रेज़िस्टेंस?", "ಸಮಾನಾಂತರದಲ್ಲಿ ಎರಡು ರೆಸಿಸ್ಟರ್: ಒಟ್ಟು ರೆಸಿಸ್ಟೆನ್ಸ್?"),
     "Parallel: R = R1 x R2 / (R1 + R2)", R2)
def _(r):
    a, b = r.choice([(10, 40), (20, 30), (12, 6), (100, 100), (60, 30), (15, 10), (40, 60), (8, 24)])
    return f"R1 = {a} ohm\nR2 = {b} ohm (in parallel)\nR total = ? (ohm, 2 decimals)", a * b / (a + b)


@num("N3305", "S33", 0.3, H("Power used by the resistor?", "रेज़िस्टर कितनी पावर लेता है?", "ರೆಸಿಸ್ಟರ್ ಬಳಸುವ ಪವರ್ ಎಷ್ಟು?"),
     "P = V x V / R", R2)
def _(r):
    V, R = r.choice([5, 10, 12, 20, 24]), r.choice([4, 8, 10, 20, 50, 100])
    return f"V = {V} V across R = {R} ohm\nP = ? (watts, 2 decimals)", V * V / R


@num("N3306", "S33", 0.9, H("Voltage divider: find Vout across R2.", "वोल्टेज डिवाइडर: R2 पर Vout निकालिए।", "ವೋಲ್ಟೇಜ್ ಡಿವೈಡರ್: R2 ಮೇಲೆ Vout?"),
     "Vout = Vin x R2 / (R1 + R2)", R2)
def _(r):
    vin, a, b = r.choice([5, 9, 12, 15]), r.choice([1, 2, 3.3, 4.7, 10]), r.choice([1, 2.2, 4.7, 10])
    return f"Vin = {vin} V\nR1 = {fmt(a)} kohm (top)\nR2 = {fmt(b)} kohm (bottom)\nVout = ? (V, 2 decimals)", vin * b / (a + b)


@num("N3307", "S33", 1.4, H("LED series resistor: what value is needed?", "LED के साथ सीरीज़ रेज़िस्टर कितना चाहिए?", "LED ಜೊತೆ ಸರಣಿ ರೆಸಿಸ್ಟರ್ ಎಷ್ಟು ಬೇಕು?"),
     "R = (Vsupply - V_LED) / I. Convert mA to A.", R2)
def _(r):
    vs, vf, ma = r.choice([5, 9, 12]), r.choice([1.8, 2.0, 3.0, 3.2]), r.choice([10, 15, 20])
    return f"Supply = {vs} V\nLED forward voltage = {fmt(vf)} V\nLED current = {ma} mA\nR = ? (ohm, 2 decimals)", (vs - vf) / (ma / 1000)


# ======================= S34 Digital logic =======================
@num("N3401", "S34", -1.2, H("Convert binary to decimal.", "बाइनरी को डेसिमल में बदलिए।", "ಬೈನರಿಯನ್ನು ಡೆಸಿಮಲ್‌ಗೆ ಬದಲಿಸಿ."),
     "Add the place values 128 64 32 16 8 4 2 1 where the bit is 1.", EXACT)
def _(r):
    n = r.randint(20, 250)
    return f"binary: {n:08b}\ndecimal = ?", n


@num("N3402", "S34", -0.6, H("Convert decimal to 8-bit binary.", "डेसिमल को 8-बिट बाइनरी में बदलिए।", "ಡೆಸಿಮಲ್ ಅನ್ನು 8-ಬಿಟ್ ಬೈನರಿಗೆ ಬದಲಿಸಿ."),
     "Divide by 2 repeatedly, read remainders bottom up, pad to 8 bits.", "bin8")
def _(r):
    n = r.randint(17, 240)
    return f"decimal: {n}\n8-bit binary = ?", f"{n:08b}"


@num("N3403", "S34", 0.2, H("Convert hexadecimal to decimal.", "हेक्साडेसिमल को डेसिमल में बदलिए।", "ಹೆಕ್ಸಾಡೆಸಿಮಲ್ ಅನ್ನು ಡೆಸಿಮಲ್‌ಗೆ ಬದಲಿಸಿ."),
     "Each hex digit is 0..15 (A=10 .. F=15). Value = first x 16 + second.", EXACT)
def _(r):
    n = r.randint(26, 255)
    return f"hex: 0x{n:02X}\ndecimal = ?", n


@num("N3404", "S34", -0.3, H("Find the output Y (0 or 1).", "आउटपुट Y निकालिए (0 या 1)।", "ಔಟ್‌ಪುಟ್ Y (0 ಅಥವಾ 1)?"),
     "Work inside the brackets first. NOT flips 0 and 1.", EXACT)
def _(r):
    a, b, c = (r.randint(0, 1) for _ in range(3))
    form = r.choice(["Y = (A AND B) OR (NOT C)", "Y = (A OR B) AND C", "Y = NOT (A AND B) XOR C"])
    if form.startswith("Y = (A AND"):
        y = (a & b) | (1 - c)
    elif form.startswith("Y = (A OR"):
        y = (a | b) & c
    else:
        y = (1 - (a & b)) ^ c
    return f"{form}\nA = {a}, B = {b}, C = {c}\nY = ?", y


@num("N3405", "S34", 1.0, H("How many flip-flops does a counter need?", "काउंटर में कितने फ़्लिप-फ़्लॉप चाहिए?", "ಕೌಂಟರ್‌ಗೆ ಎಷ್ಟು ಫ್ಲಿಪ್-ಫ್ಲಾಪ್ ಬೇಕು?"),
     "n flip-flops count 2^n states. Smallest n with 2^n >= N.", EXACT)
def _(r):
    N = r.choice([5, 6, 10, 12, 20, 24, 60, 100])
    return f"MOD-{N} counter (counts 0 to {N - 1})\nminimum flip-flops = ?", math.ceil(math.log2(N))


@num("N3406", "S34", 1.3, H("8-bit two's complement: what signed decimal is this?", "8-बिट टू'ज़ कॉम्प्लिमेंट: यह कौन सी साइन वाली संख्या है?", "8-ಬಿಟ್ ಟೂಸ್ ಕಾಂಪ್ಲಿಮೆಂಟ್: ಇದು ಯಾವ ಚಿಹ್ನೆಯ ಸಂಖ್ಯೆ?"),
     "If the top bit is 1, value = unsigned value - 256.", EXACT)
def _(r):
    n = r.randint(-120, -3)
    return f"bits: {n & 0xFF:08b}\nsigned decimal = ?", n


# ======================= S35 Microcontrollers and embedded C =======================
@num("N3501", "S35", -0.8, H("Embedded C: what is the value?", "Embedded C: वैल्यू क्या होगी?", "Embedded C: ಮೌಲ್ಯ ಎಷ್ಟು?"),
     "1 << n means 2 to the power n.", EXACT)
def _(r):
    n = r.randint(2, 7)
    return f"unsigned char x = 1 << {n};\nx = ? (decimal)", 1 << n


@num("N3502", "S35", 0.2, H("Embedded C: what is the result of the bitwise AND?", "Embedded C: बिटवाइज़ AND का नतीजा?", "Embedded C: ಬಿಟ್‌ವೈಸ್ AND ಫಲಿತಾಂಶ?"),
     "AND keeps a bit only where both numbers have 1.", EXACT)
def _(r):
    a, b = r.randint(16, 255), r.choice([0x0F, 0xF0, 0x3C, 0x55, 0xAA])
    return f"unsigned char a = 0x{a:02X};\nunsigned char m = 0x{b:02X};\nunsigned char y = a & m;\ny = ? (decimal)", a & b


@num("N3503", "S35", 0.7, H("Embedded C: PORT value after setting one bit?", "Embedded C: एक बिट सेट करने के बाद PORT?", "Embedded C: ಒಂದು ಬಿಟ್ ಸೆಟ್ ಮಾಡಿದ ನಂತರ PORT?"),
     "x | (1 << n) sets bit n and keeps the others.", EXACT)
def _(r):
    v, n = r.randint(0, 255), r.randint(0, 7)
    return f"unsigned char PORT = 0x{v:02X};\nPORT = PORT | (1 << {n});\nPORT = ? (decimal)", v | (1 << n)


@num("N3504", "S35", 1.0, H("10-bit ADC reading: what is the input voltage?", "10-बिट ADC रीडिंग: इनपुट वोल्टेज कितना है?", "10-ಬಿಟ್ ADC ರೀಡಿಂಗ್: ಇನ್‌ಪುಟ್ ವೋಲ್ಟೇಜ್ ಎಷ್ಟು?"),
     "V = reading x Vref / 1023 (some books use 1024; both accepted).", (0.01, 0.005))
def _(r):
    vref, n = r.choice([3.3, 5.0]), r.randint(100, 1000)
    return f"ADC: 10-bit, Vref = {fmt(vref)} V\nreading = {n}\nV = ? (volts, 2 decimals)", n * vref / 1023


@num("N3505", "S35", 1.4, H("Timer: how long until overflow?", "टाइमर: ओवरफ़्लो में कितना समय?", "ಟೈಮರ್: ಓವರ್‌ಫ್ಲೋಗೆ ಎಷ್ಟು ಸಮಯ?"),
     "tick = prescaler / clock. time = counts x tick.", R2)
def _(r):
    f, p, cnt = r.choice([8, 16]), r.choice([8, 64, 256]), r.choice([250, 256, 1000])
    return f"clock = {f} MHz\nprescaler = {p}\ncounts = {cnt}\ntime = ? (ms, 2 decimals)", cnt * p / (f * 1e6) * 1000


@num("N3506", "S35", 1.6, H("UART 8N1: how many bytes per second at most?", "UART 8N1: एक सेकंड में अधिकतम कितने बाइट?", "UART 8N1: ಸೆಕೆಂಡಿಗೆ ಗರಿಷ್ಠ ಎಷ್ಟು ಬೈಟ್?"),
     "8N1 sends 10 bits per byte (start + 8 data + stop).", R2)
def _(r):
    b = r.choice([9600, 19200, 38400, 57600, 115200])
    return f"baud rate = {b}\nformat = 8N1\nbytes per second = ?", b / 10


# ======================= S36 Signals and communication =======================
@num("N3601", "S36", -1.2, H("Find the frequency from the period.", "पीरियड से फ़्रीक्वेंसी निकालिए।", "ಅವಧಿಯಿಂದ ಆವರ್ತನ ಕಂಡುಹಿಡಿಯಿರಿ."),
     "f = 1 / T. Convert ms to seconds.", R2)
def _(r):
    t = r.choice([0.5, 1, 2, 4, 5, 8, 10, 20])
    return f"T = {fmt(t)} ms\nf = ? (Hz)", 1000 / t


@num("N3602", "S36", -0.4, H("Nyquist: minimum sampling rate?", "नाइक्विस्ट: न्यूनतम सैंपलिंग रेट?", "ನೈಕ್ವಿಸ್ಟ್: ಕನಿಷ್ಠ ಸ್ಯಾಂಪ್ಲಿಂಗ್ ದರ?"),
     "fs >= 2 x highest frequency.")
def _(r):
    f = r.choice([3.4, 4, 8, 10, 15, 20, 22])
    return f"highest signal frequency = {fmt(f)} kHz\nminimum sampling rate = ? (kHz)", 2 * f


@num("N3603", "S36", 0.0, H("Find the wavelength.", "तरंगदैर्ध्य (wavelength) निकालिए।", "ತರಂಗಾಂತರ ಕಂಡುಹಿಡಿಯಿರಿ."),
     "lambda = c / f, c = 3 x 10^8 m/s.", R2)
def _(r):
    f = r.choice([88, 100, 150, 300, 600, 900])
    return f"f = {f} MHz\nc = 3 x 10^8 m/s\nwavelength = ? (metres, 2 decimals)", 3e8 / (f * 1e6)


@num("N3604", "S36", 0.3, H("AM: bandwidth needed?", "AM: कितनी बैंडविड्थ चाहिए?", "AM: ಬೇಕಾದ ಬ್ಯಾಂಡ್‌ವಿಡ್ತ್?"),
     "DSB AM bandwidth = 2 x highest message frequency.")
def _(r):
    f = r.choice([3, 4.5, 5, 10, 15])
    return f"AM (double sideband)\nhighest message frequency = {fmt(f)} kHz\nbandwidth = ? (kHz)", 2 * f


@num("N3605", "S36", 0.8, H("Gain in decibels?", "डेसिबल में गेन?", "ಡೆಸಿಬೆಲ್‌ನಲ್ಲಿ ಗೇನ್?"),
     "dB = 10 x log10(Pout / Pin).", (0.06, 0.01))
def _(r):
    pin, k = r.choice([1, 2, 5]), r.choice([2, 4, 10, 20, 100, 1000])
    return f"Pin = {pin} mW\nPout = {pin * k} mW\ngain = ? (dB, 1 decimal)", 10 * math.log10(k)


@num("N3606", "S36", 1.0, H("PCM: bit rate?", "PCM: बिट रेट?", "PCM: ಬಿಟ್ ದರ?"),
     "bit rate = samples per second x bits per sample.")
def _(r):
    fs, n = r.choice([8, 16, 44.1, 48]), r.choice([8, 12, 16])
    return f"sampling rate = {fmt(fs)} kHz\nbits per sample = {n}\nbit rate = ? (kbps, one channel)", fs * n


# ======================= S37 PCB design =======================
@num("N3701", "S37", 0.0, H("SMD resistor code: what is the value?", "SMD रेज़िस्टर कोड: वैल्यू क्या है?", "SMD ರೆಸಿಸ್ಟರ್ ಕೋಡ್: ಮೌಲ್ಯ ಎಷ್ಟು?"),
     "3-digit code: first two digits, then that many zeros.", EXACT)
def _(r):
    a, z = r.choice([10, 22, 33, 47, 56, 68, 82]), r.randint(0, 4)
    return f"marking: {a}{z}\nvalue = ? (ohm)", a * 10 ** z


@num("N3702", "S37", 0.5, H("Convert track width from mm to mil.", "ट्रैक चौड़ाई mm से mil में बदलिए।", "ಟ್ರ್ಯಾಕ್ ಅಗಲ mm ನಿಂದ mil ಗೆ ಬದಲಿಸಿ."),
     "1 mil = 0.0254 mm, so mil = mm / 0.0254.", (0.6, 0.01))
def _(r):
    mm = r.choice([0.2, 0.25, 0.3, 0.4, 0.5, 1.0])
    return f"width = {fmt(mm)} mm\n1 mil = 0.0254 mm\nwidth = ? (mil, nearest whole)", mm / 0.0254


@num("N3703", "S37", 0.6, H("4-band colour code: resistor value?", "4-बैंड कलर कोड: रेज़िस्टर वैल्यू?", "4-ಬ್ಯಾಂಡ್ ಬಣ್ಣ ಕೋಡ್: ರೆಸಿಸ್ಟರ್ ಮೌಲ್ಯ?"),
     "black0 brown1 red2 orange3 yellow4 green5 blue6 violet7 grey8 white9. Two digits x 10^third.", EXACT)
def _(r):
    cols = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"]
    d1, d2, m = r.randint(1, 9), r.randint(0, 9), r.randint(0, 4)
    return f"bands: {cols[d1]}, {cols[d2]}, {cols[m]}, gold\nvalue = ? (ohm)", (d1 * 10 + d2) * 10 ** m


# ======================= S38 Measurement instruments =======================
@num("N3801", "S38", -0.5, H("Oscilloscope: peak-to-peak voltage?", "ऑसिलोस्कोप: पीक-टू-पीक वोल्टेज?", "ಆಸಿಲೋಸ್ಕೋಪ್: ಪೀಕ್-ಟು-ಪೀಕ್ ವೋಲ್ಟೇಜ್?"),
     "Vpp = divisions x volts/div.")
def _(r):
    d, v = r.choice([2, 3, 4, 5, 6]), r.choice([0.5, 1, 2, 5])
    return f"wave height = {d} divisions\nscale = {fmt(v)} V/div\nVpp = ? (V)", d * v


@num("N3802", "S38", 0.6, H("Oscilloscope: frequency of the wave?", "ऑसिलोस्कोप: तरंग की फ़्रीक्वेंसी?", "ಆಸಿಲೋಸ್ಕೋಪ್: ತರಂಗದ ಆವರ್ತನ?"),
     "T = divisions x time/div, f = 1 / T.", R2)
def _(r):
    d, t = r.choice([2, 4, 5, 8]), r.choice([0.1, 0.2, 0.5, 1, 2])
    return f"one cycle = {d} divisions\nscale = {fmt(t)} ms/div\nf = ? (Hz)", 1000 / (d * t)


@num("N3803", "S38", 0.4, H("Sine wave: find the RMS voltage.", "साइन वेव: RMS वोल्टेज निकालिए।", "ಸೈನ್ ತರಂಗ: RMS ವೋಲ್ಟೇಜ್?"),
     "Vrms = Vpeak / sqrt(2) = 0.707 x Vpeak.", R2)
def _(r):
    vp = r.choice([5, 10, 12, 20, 50, 325])
    return f"Vpeak = {vp} V\nVrms = ? (V, 2 decimals)", vp / math.sqrt(2)


@num("N3804", "S38", 0.0, H("Meter reading: percentage error?", "मीटर रीडिंग: प्रतिशत त्रुटि?", "ಮೀಟರ್ ರೀಡಿಂಗ್: ಶೇಕಡಾ ದೋಷ?"),
     "% error = (measured - true) / true x 100. Keep the sign.", R2)
def _(r):
    t = r.choice([100, 200, 230, 250, 500])
    m = t + r.choice([-6, -4, -3, -2, 2, 3, 5, 8])
    return f"true value = {t} V\nmeter reads = {m} V\n% error = ? (2 decimals)", (m - t) / t * 100


# ======================= S39 AC circuits and power =======================
@num("N3901", "S39", -1.4, H("Energy used: how many units (kWh)?", "बिजली खपत: कितनी यूनिट (kWh)?", "ವಿದ್ಯುತ್ ಬಳಕೆ: ಎಷ್ಟು ಯೂನಿಟ್ (kWh)?"),
     "kWh = watts x hours / 1000.", R2)
def _(r):
    w, h, d = r.choice([60, 100, 750, 1000, 1500, 2000]), r.choice([2, 3, 4, 5, 8]), r.choice([10, 30])
    return f"appliance = {w} W\nuse = {h} hours/day for {d} days\nenergy = ? (kWh)", w * h * d / 1000


@num("N3902", "S39", -0.8, H("Apparent power?", "आभासी (apparent) पावर?", "ಆಭಾಸ (apparent) ಪವರ್?"),
     "S = V x I (in VA, divide by 1000 for kVA).", R2)
def _(r):
    i = r.choice([5, 8, 10, 13, 16, 20])
    return f"V = 230 V (single phase)\nI = {i} A\nS = ? (kVA, 2 decimals)", 230 * i / 1000


@num("N3903", "S39", -0.3, H("Real power taken by the load?", "लोड की वास्तविक (real) पावर?", "ಲೋಡ್‌ನ ನಿಜವಾದ (real) ಪವರ್?"),
     "P = V x I x power factor.", R2)
def _(r):
    i, pf = r.choice([4, 5, 8, 10]), r.choice([0.8, 0.85, 0.9, 0.95])
    return f"V = 230 V, I = {i} A\npower factor = {fmt(pf)}\nP = ? (watts)", 230 * i * pf


@num("N3904", "S39", 0.9, H("Three-phase load: real power?", "थ्री-फ़ेज़ लोड: वास्तविक पावर?", "ಮೂರು-ಫೇಸ್ ಲೋಡ್: ನಿಜವಾದ ಪವರ್?"),
     "P = sqrt(3) x VL x IL x pf.", R2)
def _(r):
    i, pf = r.choice([10, 15, 20, 25, 30]), r.choice([0.8, 0.85, 0.9])
    return f"line voltage = 415 V\nline current = {i} A\npf = {fmt(pf)}\nP = ? (kW, 2 decimals)", math.sqrt(3) * 415 * i * pf / 1000


@num("N3905", "S39", 1.0, H("Inductive reactance at 50 Hz?", "50 Hz पर इंडक्टिव रिएक्टेंस?", "50 Hz ನಲ್ಲಿ ಇಂಡಕ್ಟಿವ್ ರಿಯಾಕ್ಟೆನ್ಸ್?"),
     "XL = 2 x pi x f x L.", R2)
def _(r):
    L = r.choice([10, 20, 50, 100, 200])
    return f"f = 50 Hz\nL = {L} mH\nXL = ? (ohm, 2 decimals)", 2 * math.pi * 50 * L / 1000


@num("N3906", "S39", 1.3, H("Find the reactive power.", "रिएक्टिव पावर निकालिए।", "ರಿಯಾಕ್ಟಿವ್ ಪವರ್ ಕಂಡುಹಿಡಿಯಿರಿ."),
     "Q = sqrt(S^2 - P^2).", R2)
def _(r):
    k = r.choice([1, 2, 5, 10])
    s, p = r.choice([(5, 4), (10, 8), (13, 12), (25, 20), (17, 15)])
    return f"S = {s * k} kVA\nP = {p * k} kW\nQ = ? (kVAR)", math.sqrt((s * k) ** 2 - (p * k) ** 2)


# ======================= S40 Motors and transformers =======================
@num("N4001", "S40", -0.6, H("Ideal transformer: secondary voltage?", "आदर्श ट्रांसफ़ॉर्मर: सेकेंडरी वोल्टेज?", "ಆದರ್ಶ ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್: ಸೆಕೆಂಡರಿ ವೋಲ್ಟೇಜ್?"),
     "Vs / Vp = Ns / Np.", R2)
def _(r):
    vp, np_, ns = 230, r.choice([500, 1000, 1150, 2300]), r.choice([50, 60, 100, 120])
    return f"Vp = {vp} V\nNp = {np_} turns\nNs = {ns} turns\nVs = ? (V, 2 decimals)", vp * ns / np_


@num("N4002", "S40", 0.3, H("Ideal transformer: secondary current?", "आदर्श ट्रांसफ़ॉर्मर: सेकेंडरी करंट?", "ಆದರ್ಶ ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್: ಸೆಕೆಂಡರಿ ಕರೆಂಟ್?"),
     "Power in = power out, so Is = Ip x Vp / Vs.", R2)
def _(r):
    ip, vs = r.choice([1, 2, 2.5, 4]), r.choice([12, 23, 46, 115])
    return f"Vp = 230 V, Ip = {fmt(ip)} A\nVs = {vs} V\nIs = ? (A, 2 decimals)", ip * 230 / vs


@num("N4003", "S40", 0.0, H("Synchronous speed of the motor?", "मोटर की सिंक्रोनस स्पीड?", "ಮೋಟರ್‌ನ ಸಿಂಕ್ರೊನಸ್ ವೇಗ?"),
     "Ns = 120 x f / P (rpm).", EXACT)
def _(r):
    p = r.choice([2, 4, 6, 8])
    return f"f = 50 Hz\npoles = {p}\nNs = ? (rpm)", 120 * 50 / p


@num("N4004", "S40", 0.9, H("Induction motor: percentage slip?", "इंडक्शन मोटर: प्रतिशत स्लिप?", "ಇಂಡಕ್ಷನ್ ಮೋಟರ್: ಶೇಕಡಾ ಸ್ಲಿಪ್?"),
     "slip % = (Ns - N) / Ns x 100, Ns = 120 f / P.", R2)
def _(r):
    p = r.choice([2, 4, 6])
    ns = 6000 / p
    n = ns - r.choice([30, 40, 45, 60, 75])
    return f"f = 50 Hz, poles = {p}\nrotor speed = {fmt(n)} rpm\nslip = ? (%)", (ns - n) / ns * 100


@num("N4005", "S40", -0.3, H("Motor efficiency?", "मोटर की दक्षता (efficiency)?", "ಮೋಟರ್ ದಕ್ಷತೆ?"),
     "efficiency % = output / input x 100.", R2)
def _(r):
    out, inp = r.choice([(3.7, 4.3), (7.5, 8.6), (11, 12.4), (5.5, 6.4), (15, 16.6)])
    return f"output = {fmt(out)} kW\ninput = {fmt(inp)} kW\nefficiency = ? (%, 2 decimals)", out / inp * 100


# ======================= S41 Electrical safety =======================
@num("N4101", "S41", 0.5, H("Shock current through the body?", "शरीर से जाने वाला शॉक करंट?", "ದೇಹದ ಮೂಲಕ ಹರಿಯುವ ಶಾಕ್ ಕರೆಂಟ್?"),
     "I = V / R. Above about 30 mA can be fatal, which is why RCCBs trip at 30 mA.", R2)
def _(r):
    R = r.choice([1000, 1500, 2000, 5000])
    return f"touch voltage = 230 V\nbody + contact resistance = {R} ohm\nI = ? (mA)", 230 / R * 1000


# ======================= S42 Wiring and protection =======================
@num("N4201", "S42", -1.0, H("Load current of the appliance?", "उपकरण का लोड करंट?", "ಉಪಕರಣದ ಲೋಡ್ ಕರೆಂಟ್?"),
     "I = P / V (resistive load).", R2)
def _(r):
    p = r.choice([1000, 1500, 2000, 2500, 3000])
    return f"heater = {p} W\nsupply = 230 V\nI = ? (A, 2 decimals)", p / 230


@num("N4202", "S42", 0.5, H("Pick the MCB: smallest standard rating above the load current.", "MCB चुनिए: लोड करंट से ऊपर की सबसे छोटी स्टैंडर्ड रेटिंग।", "MCB ಆಯ್ಕೆ: ಲೋಡ್ ಕರೆಂಟ್‌ಗಿಂತ ಹೆಚ್ಚಿನ ಚಿಕ್ಕ ಸ್ಟ್ಯಾಂಡರ್ಡ್ ರೇಟಿಂಗ್."),
     "Find I = P / V, then the next size up from 6, 10, 16, 20, 25, 32, 40 A.", EXACT)
def _(r):
    p = r.choice([1200, 2000, 2800, 3500, 4200, 5000, 6500])
    i = p / 230
    rating = next(x for x in [6, 10, 16, 20, 25, 32, 40] if x >= i)
    return f"load = {p} W at 230 V\nstandard MCBs: 6 10 16 20 25 32 40 A\nMCB = ? (A)", rating


@num("N4203", "S42", 1.2, H("Voltage drop in the cable run?", "केबल में वोल्टेज ड्रॉप?", "ಕೇಬಲ್‌ನಲ್ಲಿ ವೋಲ್ಟೇಜ್ ಡ್ರಾಪ್?"),
     "Current flows out and back: drop = I x (2 x length x resistance per metre).", R2)
def _(r):
    i, L, rpm = r.choice([10, 16, 20]), r.choice([20, 30, 40, 50]), r.choice([0.0074, 0.0121, 0.0183])
    return f"current = {i} A\none-way length = {L} m\nresistance = {rpm} ohm per metre per core\ndrop = ? (V, 2 decimals)", i * 2 * L * rpm


# ======================= S43 Stoichiometry =======================
MOLAR = {"NaCl": 58.5, "H2O": 18, "CO2": 44, "NaOH": 40, "CaCO3": 100, "H2SO4": 98, "HCl": 36.5}


@num("N4301", "S43", -1.2, H("How many moles?", "कितने मोल?", "ಎಷ್ಟು ಮೋಲ್?"),
     "moles = mass / molar mass.", R2)
def _(r):
    s = r.choice(list(MOLAR))
    m = r.choice([1, 2, 3, 5, 10]) * MOLAR[s] * r.choice([0.5, 1, 1.5])
    return f"substance = {s} (molar mass {fmt(MOLAR[s])} g/mol)\nmass = {fmt(m)} g\nmoles = ?", m / MOLAR[s]


@num("N4302", "S43", -0.8, H("Mass of the substance?", "पदार्थ का द्रव्यमान?", "ವಸ್ತುವಿನ ದ್ರವ್ಯರಾಶಿ?"),
     "mass = moles x molar mass.", R2)
def _(r):
    s, n = r.choice(list(MOLAR)), r.choice([0.2, 0.25, 0.5, 2, 3, 4])
    return f"substance = {s} (molar mass {fmt(MOLAR[s])} g/mol)\nmoles = {fmt(n)}\nmass = ? (g)", n * MOLAR[s]


@num("N4303", "S43", 0.2, H("Molarity of the NaOH solution?", "NaOH घोल की मोलरिटी?", "NaOH ದ್ರಾವಣದ ಮೋಲಾರಿಟಿ?"),
     "M = (mass / 40) / volume in litres.", R2)
def _(r):
    g, ml = r.choice([2, 4, 5, 8, 10, 20]), r.choice([250, 500, 1000])
    return f"NaOH dissolved = {g} g (40 g/mol)\nsolution volume = {ml} mL\nM = ? (mol/L)", g / 40 / (ml / 1000)


@num("N4304", "S43", 0.6, H("Limestone is heated: CaCO3 -> CaO + CO2. Mass of CO2?", "चूना पत्थर गरम: CaCO3 -> CaO + CO2. CO2 का द्रव्यमान?", "ಸುಣ್ಣದ ಕಲ್ಲು ಕಾಯಿಸಿದಾಗ CaCO3 -> CaO + CO2. CO2 ದ್ರವ್ಯರಾಶಿ?"),
     "1 mol CaCO3 (100 g) gives 1 mol CO2 (44 g).", R2)
def _(r):
    kg = r.choice([50, 100, 250, 500, 1000])
    return f"CaCO3 = {kg} kg (100 g/mol)\nCO2 = 44 g/mol\nCO2 formed = ? (kg)", kg * 0.44


@num("N4305", "S43", 0.4, H("Reactor conversion?", "रिएक्टर कन्वर्ज़न?", "ರಿಯಾಕ್ಟರ್ ಪರಿವರ್ತನೆ (conversion)?"),
     "conversion % = (fed - left) / fed x 100.", R2)
def _(r):
    fed = r.choice([100, 200, 250, 400, 500])
    left = round(fed * r.choice([0.05, 0.1, 0.15, 0.2, 0.35]))
    return f"A fed = {fed} kmol/h\nA unreacted out = {left} kmol/h\nconversion of A = ? (%)", (fed - left) / fed * 100


@num("N4306", "S43", 1.0, H("Two streams mix: salt concentration of the outlet?", "दो धाराएँ मिलती हैं: आउटलेट में नमक की सांद्रता?", "ಎರಡು ಹರಿವು ಸೇರುತ್ತವೆ: ಹೊರಹರಿವಿನಲ್ಲಿ ಉಪ್ಪಿನ ಸಾಂದ್ರತೆ?"),
     "salt balance: F1 x c1 + F2 x c2 = (F1 + F2) x c.", R2)
def _(r):
    f1, c1, f2, c2 = r.choice([100, 200, 300]), r.choice([5, 10, 20]), r.choice([100, 150, 200]), r.choice([1, 2, 0])
    return (f"stream 1: {f1} kg/h at {c1}% salt\nstream 2: {f2} kg/h at {c2}% salt\noutlet salt = ? (%, 2 decimals)",
            (f1 * c1 + f2 * c2) / (f1 + f2))


@num("N4307", "S43", 1.5, H("2 H2 + O2 -> 2 H2O. How many moles of water form?", "2 H2 + O2 -> 2 H2O. पानी के कितने मोल बनेंगे?", "2 H2 + O2 -> 2 H2O. ಎಷ್ಟು ಮೋಲ್ ನೀರು ಆಗುತ್ತದೆ?"),
     "Find the limiting reactant: H2 needs half as many moles of O2.", R2)
def _(r):
    h, o = r.choice([2, 3, 4, 6, 8, 10]), r.choice([1, 2, 3, 4, 5])
    return f"H2 = {h} mol\nO2 = {o} mol\nwater formed = ? (mol)", min(h, 2 * o)


# ======================= S44 Reactions and pH =======================
@num("N4401", "S44", -1.0, H("pH of the solution?", "घोल का pH?", "ದ್ರಾವಣದ pH?"),
     "pH = -log10[H+].", R2)
def _(r):
    n = r.randint(1, 6)
    return f"[H+] = 1 x 10^-{n} mol/L\npH = ?", n


@num("N4402", "S44", -0.4, H("Find the pH from the pOH (25 C).", "pOH से pH निकालिए (25 C)।", "pOH ನಿಂದ pH (25 C)?"),
     "pH + pOH = 14 at 25 C.", R2)
def _(r):
    p = r.choice([2, 3, 3.5, 4.2, 5, 6.5, 9, 11])
    return f"pOH = {fmt(p)}\npH = ?", 14 - p


@num("N4403", "S44", 0.8, H("pH of a strong acid (HCl)?", "प्रबल अम्ल (HCl) का pH?", "ಪ್ರಬಲ ಆಮ್ಲ (HCl) pH?"),
     "HCl fully ionises: [H+] = c. pH = -log10(c).", (0.02, 0.0))
def _(r):
    a, n = r.choice([2, 3, 5]), r.choice([2, 3, 4])
    c = a * 10 ** -n
    return f"HCl concentration = {a} x 10^-{n} mol/L\npH = ? (2 decimals)", -math.log10(c)


@num("N4404", "S44", 1.4, H("pH of a strong base (NaOH) at 25 C?", "प्रबल क्षार (NaOH) का pH (25 C)?", "ಪ್ರಬಲ ಕ್ಷಾರ (NaOH) pH (25 C)?"),
     "pOH = -log10[OH-], pH = 14 - pOH.", (0.02, 0.0))
def _(r):
    a, n = r.choice([1, 2, 5]), r.choice([1, 2, 3])
    c = a * 10 ** -n
    return f"NaOH concentration = {a} x 10^-{n} mol/L\npH = ? (2 decimals)", 14 + math.log10(c)


@num("N4405", "S44", 0.0, H("Dilution: final volume needed?", "डाइल्यूशन: कितना अंतिम आयतन चाहिए?", "ದುರ್ಬಲಗೊಳಿಸುವಿಕೆ: ಅಂತಿಮ ಘನಫಲ ಎಷ್ಟು?"),
     "C1 x V1 = C2 x V2.", R2)
def _(r):
    c1, v1, c2 = r.choice([1, 2, 5]), r.choice([10, 20, 25, 50]), r.choice([0.1, 0.2, 0.5])
    return f"stock = {c1} M, take {v1} mL\nwanted = {fmt(c2)} M\nfinal volume = ? (mL)", c1 * v1 / c2


@num("N4406", "S44", 0.5, H("Titration: concentration of the HCl?", "टाइट्रेशन: HCl की सांद्रता?", "ಟೈಟ್ರೇಷನ್: HCl ಸಾಂದ್ರತೆ?"),
     "1:1 reaction, so M_acid x V_acid = M_base x V_base.", (0.002, 0.005))
def _(r):
    va, mb, vb = r.choice([10, 20, 25]), r.choice([0.1, 0.05, 0.2]), r.choice([12.5, 15.0, 18.4, 20.0, 22.6])
    return f"HCl taken = {va} mL\nNaOH = {fmt(mb)} M, used = {fmt(vb)} mL\nHCl = ? (M, 3 decimals)", mb * vb / va


# ======================= S45 Unit operations =======================
@num("N4501", "S45", -0.8, H("Residence time in the tank?", "टैंक में रेज़िडेंस टाइम?", "ಟ್ಯಾಂಕ್‌ನಲ್ಲಿ ರೆಸಿಡೆನ್ಸ್ ಸಮಯ?"),
     "tau = volume / volumetric flow.", R2)
def _(r):
    v, q = r.choice([2, 5, 6, 10, 12]), r.choice([0.5, 1, 2, 3])
    return f"liquid volume = {v} m3\nflow = {fmt(q)} m3/min\nresidence time = ? (min)", v / q


@num("N4502", "S45", -0.4, H("Volumetric flow in the pipe?", "पाइप में वॉल्यूमेट्रिक फ़्लो?", "ಪೈಪ್‌ನಲ್ಲಿ ಘನ ಹರಿವು?"),
     "Q = velocity x area. Convert m3/s to m3/h by x 3600.", R2)
def _(r):
    a, v = r.choice([0.002, 0.005, 0.01]), r.choice([1, 1.5, 2, 2.5])
    return f"pipe area = {a} m2\nvelocity = {fmt(v)} m/s\nQ = ? (m3/h)", a * v * 3600


@num("N4503", "S45", 0.2, H("Heat needed to warm the water?", "पानी गरम करने के लिए कितनी ऊष्मा?", "ನೀರು ಬಿಸಿ ಮಾಡಲು ಬೇಕಾದ ಶಾಖ?"),
     "Q = m x Cp x (T2 - T1). Cp water = 4.18 kJ/kg K. kg/s x kJ/kg = kW.", R2)
def _(r):
    m, t1, t2 = r.choice([0.5, 1, 2, 2.5]), r.choice([25, 30]), r.choice([60, 70, 80])
    return f"water flow = {fmt(m)} kg/s\nT in = {t1} C, T out = {t2} C\nCp = 4.18 kJ/kg K\nheat duty = ? (kW)", m * 4.18 * (t2 - t1)


@num("N4504", "S45", 1.2, H("Distillation: distillate flow from the overall balance?", "आसवन: कुल बैलेंस से डिस्टिलेट फ़्लो?", "ಆಸವನ: ಒಟ್ಟು ಸಮತೋಲನದಿಂದ ಡಿಸ್ಟಿಲೇಟ್ ಹರಿವು?"),
     "F = D + B and F xF = D xD + B xB, so D = F (xF - xB) / (xD - xB).", R2)
def _(r):
    f, xf, xd, xb = r.choice([100, 200, 500]), r.choice([0.4, 0.5, 0.6]), r.choice([0.9, 0.95]), r.choice([0.05, 0.1])
    return (f"feed F = {f} kmol/h, xF = {fmt(xf)}\ndistillate xD = {fmt(xd)}\nbottoms xB = {fmt(xb)}\nD = ? (kmol/h, 2 decimals)",
            f * (xf - xb) / (xd - xb))


@num("N4505", "S45", 1.5, H("Counter-current exchanger: find the LMTD.", "काउंटर-करंट एक्सचेंजर: LMTD निकालिए।", "ಕೌಂಟರ್-ಕರೆಂಟ್ ಎಕ್ಸ್‌ಚೇಂಜರ್: LMTD?"),
     "dT1 = Th,in - Tc,out ; dT2 = Th,out - Tc,in ; LMTD = (dT1 - dT2) / ln(dT1 / dT2).", (0.1, 0.01))
def _(r):
    thi, tho, tci, tco = r.choice([(150, 90, 30, 70), (120, 60, 25, 55), (100, 50, 20, 60), (180, 100, 40, 90)])
    d1, d2 = thi - tco, tho - tci
    return f"hot: {thi} C in, {tho} C out\ncold: {tci} C in, {tco} C out\nLMTD = ? (C, 2 decimals)", (d1 - d2) / math.log(d1 / d2)


# ======================= S47 Lab measurement =======================
@num("N4701", "S47", -1.4, H("Mean of the replicate readings?", "दोहराई गई रीडिंग्स का औसत?", "ಪುನರಾವರ್ತಿತ ರೀಡಿಂಗ್‌ಗಳ ಸರಾಸರಿ?"),
     "mean = sum / count.", R2)
def _(r):
    base = r.choice([10.0, 12.5, 20.0, 24.8])
    xs = [round(base + r.choice([-0.2, -0.1, 0, 0.1, 0.2, 0.3]), 2) for _ in range(4)]
    return "burette readings (mL):\n" + ", ".join(fmt(x) for x in xs) + "\nmean = ? (mL, 2 decimals)", sum(xs) / 4


@num("N4702", "S47", -0.3, H("Percentage error of the result?", "नतीजे की प्रतिशत त्रुटि?", "ಫಲಿತಾಂಶದ ಶೇಕಡಾ ದೋಷ?"),
     "% error = |measured - true| / true x 100.", R2)
def _(r):
    t = r.choice([0.1, 0.2, 0.5, 1.0])
    m = round(t * r.choice([0.96, 0.97, 0.98, 1.02, 1.03, 1.05]), 4)
    return f"certified value = {fmt(t)} M\nyour result = {m} M\n% error = ? (2 decimals)", abs(m - t) / t * 100


@num("N4703", "S47", 0.2, H("Concentration after the dilution?", "डाइल्यूशन के बाद सांद्रता?", "ದುರ್ಬಲಗೊಳಿಸಿದ ನಂತರ ಸಾಂದ್ರತೆ?"),
     "C2 = C1 x (pipette volume / flask volume).", R2)
def _(r):
    c, p, f = r.choice([100, 250, 500, 1000]), r.choice([1, 2, 5, 10]), r.choice([50, 100, 250])
    return f"stock = {c} ppm\npipette {p} mL into a {f} mL flask, fill to mark\nnew conc = ? (ppm)", c * p / f


@num("N4704", "S47", 0.9, H("Calibration line: concentration of the sample?", "कैलिब्रेशन लाइन: सैंपल की सांद्रता?", "ಕ್ಯಾಲಿಬ್ರೇಷನ್ ರೇಖೆ: ಮಾದರಿಯ ಸಾಂದ್ರತೆ?"),
     "absorbance = m x conc + c, so conc = (A - c) / m.", R2)
def _(r):
    m, c, x = r.choice([0.05, 0.08, 0.1, 0.12]), r.choice([0.01, 0.02, 0.005]), r.choice([2, 3, 4, 5, 6, 8])
    a = round(m * x + c, 3)
    return f"line: A = {m} x conc + {c}\nsample A = {a}\nconc = ? (mg/L, 2 decimals)", (a - c) / m


@num("N4705", "S47", 1.4, H("Relative standard deviation (%RSD) of the readings?", "रीडिंग्स का %RSD?", "ರೀಡಿಂಗ್‌ಗಳ %RSD?"),
     "%RSD = sample standard deviation / mean x 100 (sample SD divides by n - 1).", (0.05, 0.02))
def _(r):
    base = r.choice([50, 100, 200])
    xs = [base + d for d in r.sample([-2, -1, 0, 1, 2, 3], 4)]
    mean = sum(xs) / 4
    sd = math.sqrt(sum((x - mean) ** 2 for x in xs) / 3)
    return "assay results: " + ", ".join(str(x) for x in xs) + "\n%RSD = ? (2 decimals)", sd / mean * 100


# ======================= S48 Algebra and functions =======================
@num("N4801", "S48", -1.4, H("Solve for x.", "x का मान निकालिए।", "x ಕಂಡುಹಿಡಿಯಿರಿ."), "Move b across, then divide by a.", R2)
def _(r):
    a, x, b = r.randint(2, 9), r.randint(-6, 12), r.randint(-20, 20)
    return f"{a}x + ({b}) = {a * x + b}\nx = ?", x


@num("N4802", "S48", -0.6, H("Evaluate the function.", "फ़ंक्शन का मान निकालिए।", "ಫಂಕ್ಷನ್ ಮೌಲ್ಯ ಕಂಡುಹಿಡಿಯಿರಿ."), "Put the value of x in and follow BODMAS.", EXACT)
def _(r):
    a, b, c, x = r.randint(1, 5), r.randint(-6, 6), r.randint(-9, 9), r.randint(-4, 5)
    return f"f(x) = {a}x^2 + ({b})x + ({c})\nf({x}) = ?", a * x * x + b * x + c


@num("N4803", "S48", -0.2, H("Slope of the line through two points?", "दो बिंदुओं से होकर रेखा का ढलान?", "ಎರಡು ಬಿಂದುಗಳ ಮೂಲಕ ರೇಖೆಯ ಇಳಿಜಾರು?"), "m = (y2 - y1) / (x2 - x1).", R2)
def _(r):
    x1, x2 = r.randint(-5, 3), r.randint(4, 10)
    y1, y2 = r.randint(-10, 10), r.randint(-10, 20)
    return f"P1 = ({x1}, {y1})\nP2 = ({x2}, {y2})\nslope = ? (2 decimals)", (y2 - y1) / (x2 - x1)


@num("N4804", "S48", 0.4, H("Arithmetic progression: sum of the first n terms?", "समांतर श्रेणी: पहले n पदों का योग?", "ಸಮಾಂತರ ಶ್ರೇಣಿ: ಮೊದಲ n ಪದಗಳ ಮೊತ್ತ?"), "S = n/2 x (2a + (n - 1) d).", EXACT)
def _(r):
    a, d, n = r.randint(1, 10), r.randint(2, 7), r.randint(8, 20)
    return f"first term a = {a}\ncommon difference d = {d}\nn = {n}\nsum = ?", n * (2 * a + (n - 1) * d) / 2


@num("N4805", "S48", 0.8, H("Quadratic equation: the larger root?", "द्विघात समीकरण: बड़ा मूल?", "ವರ್ಗ ಸಮೀಕರಣ: ದೊಡ್ಡ ಮೂಲ?"), "Factorise or use x = (-b +/- sqrt(b^2 - 4ac)) / 2a.", R2)
def _(r):
    p, q = r.randint(-6, 3), r.randint(4, 9)
    return f"x^2 + ({-(p + q)})x + ({p * q}) = 0\nlarger root = ?", max(p, q)


@num("N4806", "S48", 1.0, H("Solve the two equations: find x.", "दोनों समीकरण हल करें: x निकालिए।", "ಎರಡು ಸಮೀಕರಣ ಬಿಡಿಸಿ: x ಕಂಡುಹಿಡಿಯಿರಿ."), "Eliminate y: multiply and subtract.", R2)
def _(r):
    while True:
        a, b, c, d = r.randint(1, 5), r.randint(1, 5), r.randint(1, 5), r.randint(-4, 5)
        if a * d - b * c != 0 and d != 0:
            break
    x, y = r.randint(-4, 6), r.randint(-4, 6)
    return f"{a}x + {b}y = {a * x + b * y}\n{c}x + ({d})y = {c * x + d * y}\nx = ?", x


@num("N4807", "S48", 1.3, H("Inverse function: find f^-1 of the value.", "व्युत्क्रम फ़ंक्शन: दिए मान का f^-1 निकालिए।", "ವಿಲೋಮ ಫಂಕ್ಷನ್: f^-1 ಕಂಡುಹಿಡಿಯಿರಿ."), "If y = ax + b then x = (y - b) / a.", R2)
def _(r):
    a, b, x = r.choice([2, 3, 4, 5]), r.randint(-9, 9), r.randint(-5, 9)
    return f"f(x) = {a}x + ({b})\nf^-1({a * x + b}) = ?", x


@num("N4808", "S48", 0.0, H("Find the logarithm.", "लघुगणक (log) निकालिए।", "ಲಘುಗಣಕ (log) ಕಂಡುಹಿಡಿಯಿರಿ."), "log_b(b^k) = k.", EXACT)
def _(r):
    b, k = r.choice([2, 3, 10]), r.randint(2, 6)
    return f"log base {b} of {b ** k} = ?", k


# ======================= S49 Probability =======================
@num("N4901", "S49", -1.4, H("One ball is picked at random. Probability it is red?", "एक गेंद बिना देखे निकाली। लाल होने की प्रायिकता?", "ಒಂದು ಚೆಂಡನ್ನು ಯಾದೃಚ್ಛಿಕವಾಗಿ ತೆಗೆದಾಗ ಕೆಂಪು ಆಗುವ ಸಂಭವನೀಯತೆ?"),
     "P = favourable / total. Fraction or decimal accepted.", R2)
def _(r):
    red, blue = r.randint(2, 8), r.randint(2, 10)
    return f"bag: {red} red, {blue} blue\nP(red) = ? (fraction or 2 decimals)", red / (red + blue)


@num("N4902", "S49", -1.0, H("Probability the event does NOT happen?", "घटना के न होने की प्रायिकता?", "ಘಟನೆ ಆಗದಿರುವ ಸಂಭವನೀಯತೆ?"), "P(not A) = 1 - P(A).", R2)
def _(r):
    p = r.choice([0.15, 0.2, 0.25, 0.35, 0.4, 0.62, 0.7])
    return f"P(rain tomorrow) = {fmt(p)}\nP(no rain) = ?", 1 - p


@num("N4903", "S49", -0.4, H("Two independent events: probability both happen?", "दो स्वतंत्र घटनाएँ: दोनों होने की प्रायिकता?", "ಎರಡು ಸ್ವತಂತ್ರ ಘಟನೆಗಳು: ಎರಡೂ ಆಗುವ ಸಂಭವನೀಯತೆ?"), "Independent: P(A and B) = P(A) x P(B).", (0.005, 0.01))
def _(r):
    a, b = r.choice([0.5, 0.6, 0.8, 0.9]), r.choice([0.3, 0.5, 0.7, 0.95])
    return f"P(bus on time) = {fmt(a)}\nP(train on time) = {fmt(b)}\nP(both on time) = ? (2 decimals)", a * b


@num("N4904", "S49", 0.5, H("Two fair dice are rolled. Probability the total is this number?", "दो पासे फेंके। कुल योग इतना होने की प्रायिकता?", "ಎರಡು ದಾಳ ಎಸೆದಾಗ ಮೊತ್ತ ಇಷ್ಟು ಆಗುವ ಸಂಭವನೀಯತೆ?"),
     "36 equal outcomes. Count pairs that give the total.", (0.005, 0.01))
def _(r):
    s = r.randint(3, 11)
    ways = sum(1 for a in range(1, 7) for b in range(1, 7) if a + b == s)
    return f"total = {s}\nP = ? (fraction or 2 decimals)", ways / 36


@num("N4905", "S49", 0.9, H("Probability of at least one head?", "कम से कम एक हेड आने की प्रायिकता?", "ಕನಿಷ್ಠ ಒಂದು ಹೆಡ್ ಬರುವ ಸಂಭವನೀಯತೆ?"), "P(at least one) = 1 - P(none) = 1 - (1/2)^n.", (0.005, 0.01))
def _(r):
    n = r.randint(2, 6)
    return f"a fair coin is tossed {n} times\nP(at least one head) = ? (fraction or 3 decimals)", 1 - 0.5 ** n


@num("N4906", "S49", 1.2, H("Expected winnings per play?", "हर खेल पर अपेक्षित (expected) कमाई?", "ಪ್ರತಿ ಆಟದ ನಿರೀಕ್ಷಿತ ಗಳಿಕೆ?"), "E = sum of (value x probability). Subtract the cost.", R2)
def _(r):
    cost, prize, n = r.choice([10, 20, 50]), r.choice([100, 150, 200, 500]), r.choice([5, 10, 20])
    return f"ticket costs Rs {cost}\n1 in {n} tickets wins Rs {prize}\nexpected gain per ticket = ? (Rs, can be negative)", prize / n - cost


@num("N4907", "S49", 1.6, H("Two items drawn WITHOUT replacement. Probability both are faulty?", "बिना वापस रखे दो चीज़ें निकालीं। दोनों ख़राब होने की प्रायिकता?", "ಹಿಂದಿರುಗಿಸದೆ ಎರಡು ತೆಗೆದಾಗ ಎರಡೂ ದೋಷಪೂರಿತ ಆಗುವ ಸಂಭವನೀಯತೆ?"),
     "P = (k/n) x ((k - 1)/(n - 1)).", (0.002, 0.01))
def _(r):
    n, k = r.choice([10, 12, 20, 25]), r.choice([2, 3, 4, 5])
    return f"box: {n} bulbs, {k} faulty\npick 2 without replacement\nP(both faulty) = ? (fraction or 3 decimals)", k / n * (k - 1) / (n - 1)


# ======================= S50 Linear algebra =======================
@num("N5001", "S50", -1.0, H("Dot product of the vectors?", "वेक्टरों का डॉट गुणनफल?", "ವೆಕ್ಟರ್‌ಗಳ ಡಾಟ್ ಗುಣಲಬ್ಧ?"), "a . b = a1 b1 + a2 b2 + a3 b3.", EXACT)
def _(r):
    a, b = [r.randint(-5, 6) for _ in range(3)], [r.randint(-5, 6) for _ in range(3)]
    return f"a = {a}\nb = {b}\na . b = ?", sum(x * y for x, y in zip(a, b))


@num("N5002", "S50", -0.8, H("Length (magnitude) of the vector?", "वेक्टर की लंबाई (परिमाण)?", "ವೆಕ್ಟರ್‌ನ ಉದ್ದ (ಪರಿಮಾಣ)?"), "|v| = sqrt(x^2 + y^2).", R2)
def _(r):
    k = r.randint(1, 4)
    x, y = r.choice([(3, 4), (5, 12), (6, 8), (8, 15), (1, 1), (2, 3)])
    return f"v = [{x * k}, {y * k}]\n|v| = ? (2 decimals)", math.hypot(x * k, y * k)


@num("N5003", "S50", -0.4, H("Determinant of the 2x2 matrix?", "2x2 मैट्रिक्स का सारणिक (determinant)?", "2x2 ಮ್ಯಾಟ್ರಿಕ್ಸ್ ಡಿಟರ್ಮಿನೆಂಟ್?"), "det [[a, b], [c, d]] = ad - bc.", EXACT)
def _(r):
    a, b, c, d = (r.randint(-6, 9) for _ in range(4))
    return f"A = [[{a}, {b}],\n     [{c}, {d}]]\ndet(A) = ?", a * d - b * c


@num("N5004", "S50", 0.4, H("Matrix product AB: what is the entry in row 1, column 2?", "मैट्रिक्स गुणनफल AB: पंक्ति 1, स्तंभ 2 का मान?", "AB ಗುಣಲಬ್ಧ: ಸಾಲು 1, ಕಾಲಮ್ 2 ಮೌಲ್ಯ?"),
     "(AB)[1][2] = row 1 of A dot column 2 of B.", EXACT)
def _(r):
    A = [[r.randint(-3, 5) for _ in range(2)] for _ in range(2)]
    B = [[r.randint(-3, 5) for _ in range(2)] for _ in range(2)]
    return f"A = {A}\nB = {B}\n(AB) row 1, col 2 = ?", A[0][0] * B[0][1] + A[0][1] * B[1][1]


@num("N5005", "S50", 1.4, H("Determinant of the 3x3 matrix?", "3x3 मैट्रिक्स का सारणिक?", "3x3 ಮ್ಯಾಟ್ರಿಕ್ಸ್ ಡಿಟರ್ಮಿನೆಂಟ್?"), "Expand along the first row with signs + - +.", EXACT)
def _(r):
    m = [[r.randint(-3, 4) for _ in range(3)] for _ in range(3)]
    det = (m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
           + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]))
    return f"A = [{m[0]},\n     {m[1]},\n     {m[2]}]\ndet(A) = ?", det


@num("N5006", "S50", 1.6, H("Inverse of the 2x2 matrix: top-left entry?", "2x2 मैट्रिक्स का व्युत्क्रम: ऊपर-बायाँ मान?", "2x2 ವಿಲೋಮ ಮ್ಯಾಟ್ರಿಕ್ಸ್: ಮೇಲಿನ ಎಡ ಮೌಲ್ಯ?"),
     "inverse = (1/det) x [[d, -b], [-c, a]]. Top-left = d / det.", R2)
def _(r):
    while True:
        a, b, c, d = (r.randint(1, 7) for _ in range(4))
        if a * d - b * c != 0:
            break
    return f"A = [[{a}, {b}],\n     [{c}, {d}]]\ninverse top-left = ? (2 decimals)", d / (a * d - b * c)


# ======================= S51 Calculus =======================
@num("N5101", "S51", -0.6, H("Derivative at the point?", "बिंदु पर अवकलज (derivative)?", "ಬಿಂದುವಿನಲ್ಲಿ ಅವಕಲಜ (derivative)?"), "d/dx (a x^n) = a n x^(n-1).", EXACT)
def _(r):
    a, n, x = r.randint(1, 5), r.randint(2, 4), r.randint(-3, 3)
    return f"f(x) = {a}x^{n}\nf'({x}) = ?", a * n * x ** (n - 1)


@num("N5102", "S51", 0.0, H("Slope of the curve at the point?", "बिंदु पर वक्र का ढलान?", "ಬಿಂದುವಿನಲ್ಲಿ ವಕ್ರದ ಇಳಿಜಾರು?"), "Differentiate each term, then put x in.", EXACT)
def _(r):
    a, b, c, x = r.randint(1, 4), r.randint(-6, 6), r.randint(-9, 9), r.randint(-3, 4)
    return f"f(x) = {a}x^3 + ({b})x^2 + ({c})x + 7\nf'({x}) = ?", 3 * a * x * x + 2 * b * x + c


@num("N5103", "S51", 0.6, H("Derivative of the exponential at x = 0?", "x = 0 पर घातांकीय फ़ंक्शन का अवकलज?", "x = 0 ನಲ್ಲಿ ಘಾತೀಯ ಫಂಕ್ಷನ್ ಅವಕಲಜ?"), "d/dx (A e^(kx)) = A k e^(kx); e^0 = 1.", R2)
def _(r):
    A, k = r.randint(1, 6), r.choice([-3, -2, -0.5, 0.5, 2, 3])
    return f"f(x) = {A} e^({fmt(k)}x)\nf'(0) = ?", A * k


@num("N5104", "S51", 0.8, H("Area under the curve (definite integral)?", "वक्र के नीचे क्षेत्रफल (निश्चित समाकल)?", "ವಕ್ರದ ಕೆಳಗಿನ ವಿಸ್ತೀರ್ಣ (ನಿಶ್ಚಿತ ಸಮಾಕಲನ)?"), "integral of a x^n dx = a x^(n+1) / (n+1).", R2)
def _(r):
    a, n, k = r.randint(1, 6), r.randint(1, 3), r.randint(1, 4)
    return f"integral from 0 to {k} of {a}x^{n} dx = ? (2 decimals)", a * k ** (n + 1) / (n + 1)


@num("N5105", "S51", 1.1, H("Profit P(q) = -a q^2 + b q. Which quantity q gives maximum profit?", "लाभ P(q) = -a q^2 + b q. किस मात्रा q पर अधिकतम लाभ?", "ಲಾಭ P(q) = -a q^2 + b q. ಯಾವ q ಗೆ ಗರಿಷ್ಠ ಲಾಭ?"),
     "Set dP/dq = -2a q + b = 0, so q = b / 2a.", R2)
def _(r):
    a, q = r.choice([1, 2, 4, 5]), r.choice([10, 15, 20, 25, 40])
    return f"P(q) = -{a}q^2 + {2 * a * q}q\nbest q = ?", q


@num("N5106", "S51", 1.5, H("Product rule: derivative at the point?", "गुणन नियम: बिंदु पर अवकलज?", "ಗುಣಲಬ್ಧ ನಿಯಮ: ಬಿಂದುವಿನಲ್ಲಿ ಅವಕಲಜ?"), "(uv)' = u'v + uv'. Here u = x^2, v = (x + a).", EXACT)
def _(r):
    a, x = r.randint(-4, 6), r.randint(-3, 4)
    return f"f(x) = x^2 (x + ({a}))\nf'({x}) = ?", 2 * x * (x + a) + x * x


# ======================= S52 Numerical reasoning =======================
@num("N5201", "S52", -1.6, H("Find the percentage.", "प्रतिशत निकालिए।", "ಶೇಕಡಾ ಕಂಡುಹಿಡಿಯಿರಿ."), "p% of N = p x N / 100.", R2)
def _(r):
    p, n = r.choice([5, 12, 15, 18, 25, 40]), r.choice([240, 360, 800, 1250, 4500])
    return f"{p}% of {n} = ?", p * n / 100


@num("N5202", "S52", -0.8, H("Percentage change in price?", "कीमत में प्रतिशत बदलाव?", "ಬೆಲೆಯಲ್ಲಿ ಶೇಕಡಾ ಬದಲಾವಣೆ?"), "% change = (new - old) / old x 100. Keep the sign.", R2)
def _(r):
    old = r.choice([40, 50, 80, 120, 200, 250])
    new = old + r.choice([-20, -10, -5, 6, 10, 30])
    return f"old price = Rs {old}\nnew price = Rs {new}\nchange = ? (%, 2 decimals)", (new - old) / old * 100


@num("N5203", "S52", -0.4, H("Split the amount in the ratio. Larger share?", "रकम को अनुपात में बाँटिए। बड़ा हिस्सा?", "ಮೊತ್ತವನ್ನು ಅನುಪಾತದಲ್ಲಿ ಹಂಚಿ. ದೊಡ್ಡ ಪಾಲು?"), "share = total x part / (sum of parts).", R2)
def _(r):
    a, b, k = r.randint(1, 5), r.randint(6, 9), r.choice([100, 250, 500, 1000])
    return f"Rs {(a + b) * k} split between two partners\nratio = {a}:{b}\nlarger share = ? (Rs)", b * k


@num("N5204", "S52", -0.2, H("Profit percentage?", "लाभ प्रतिशत?", "ಲಾಭ ಶೇಕಡಾ?"), "profit % = (SP - CP) / CP x 100.", R2)
def _(r):
    cp = r.choice([80, 120, 150, 400, 640])
    sp = round(cp * r.choice([1.1, 1.125, 1.2, 1.25, 1.3]))
    return f"cost price = Rs {cp}\nselling price = Rs {sp}\nprofit = ? (%, 2 decimals)", (sp - cp) / cp * 100


@num("N5205", "S52", 0.6, H("Price goes up then down. Net change?", "कीमत पहले बढ़ी फिर घटी। कुल बदलाव?", "ಬೆಲೆ ಏರಿ ನಂತರ ಇಳಿಯಿತು. ಒಟ್ಟು ಬದಲಾವಣೆ?"), "net = (1 + a/100)(1 - b/100) - 1, as a percent.", R2)
def _(r):
    a, b = r.choice([10, 20, 25, 50]), r.choice([10, 20, 25, 40])
    return f"up {a}%, then down {b}%\nnet change = ? (%, minus if a fall)", ((1 + a / 100) * (1 - b / 100) - 1) * 100


@num("N5206", "S52", 1.0, H("Working together: how many days?", "साथ काम करें तो कितने दिन?", "ಒಟ್ಟಿಗೆ ಕೆಲಸ ಮಾಡಿದರೆ ಎಷ್ಟು ದಿನ?"), "rates add: 1/a + 1/b per day. days = ab / (a + b).", R2)
def _(r):
    a, b = r.choice([(10, 15), (12, 24), (6, 12), (20, 30), (8, 24), (15, 30)])
    return f"Ravi alone: {a} days\nMeena alone: {b} days\ntogether = ? (days)", a * b / (a + b)


@num("N5207", "S52", 1.3, H("Average speed for the round trip?", "आने-जाने की औसत गति?", "ಹೋಗಿ ಬರುವ ಸರಾಸರಿ ವೇಗ?"), "Same distance both ways: average = 2 v1 v2 / (v1 + v2), not the simple mean.", R2)
def _(r):
    v1, v2 = r.choice([(30, 60), (40, 60), (20, 30), (60, 90), (45, 30)])
    return f"going: {v1} km/h\ncoming back: {v2} km/h (same road)\naverage speed = ? (km/h)", 2 * v1 * v2 / (v1 + v2)


# ======================= S15 Machine learning basics =======================
@num("N1501", "S15", -1.2, H("Train/test split: how many rows go to the test set?", "ट्रेन/टेस्ट स्प्लिट: टेस्ट में कितनी पंक्तियाँ?", "ಟ್ರೈನ್/ಟೆಸ್ಟ್ ವಿಭಜನೆ: ಟೆಸ್ಟ್‌ಗೆ ಎಷ್ಟು ಸಾಲು?"),
     "test rows = total x test fraction.", EXACT)
def _(r):
    n, p = r.choice([500, 1000, 2500, 4000, 12000]), r.choice([10, 20, 25, 30])
    return f"dataset = {n} rows\ntest_size = {p / 100}\ntest rows = ?", n * p / 100


# ======================= S53 Model evaluation =======================
def _cm(r):
    return r.randint(20, 90), r.randint(3, 30), r.randint(3, 30), r.randint(100, 600)


def _cm_text(tp, fp, fn, tn):
    return f"confusion matrix (positive = fraud)\nTP = {tp}  FP = {fp}\nFN = {fn}  TN = {tn}"


@num("N5301", "S53", -0.8, H("Accuracy of the model?", "मॉडल की एक्युरेसी?", "ಮಾದರಿಯ ನಿಖರತೆ (accuracy)?"), "accuracy = (TP + TN) / all.", (0.006, 0.0))
def _(r):
    tp, fp, fn, tn = _cm(r)
    return _cm_text(tp, fp, fn, tn) + "\naccuracy = ? (decimal, 2 places)", (tp + tn) / (tp + fp + fn + tn)


@num("N5302", "S53", 0.0, H("Precision of the model?", "मॉडल की प्रिसिज़न?", "ಮಾದರಿಯ ಪ್ರಿಸಿಷನ್?"), "precision = TP / (TP + FP): of those flagged, how many were right.", (0.006, 0.0))
def _(r):
    tp, fp, fn, tn = _cm(r)
    return _cm_text(tp, fp, fn, tn) + "\nprecision = ? (decimal, 2 places)", tp / (tp + fp)


@num("N5303", "S53", 0.2, H("Recall of the model?", "मॉडल की रिकॉल?", "ಮಾದರಿಯ ರಿಕಾಲ್?"), "recall = TP / (TP + FN): of real frauds, how many were caught.", (0.006, 0.0))
def _(r):
    tp, fp, fn, tn = _cm(r)
    return _cm_text(tp, fp, fn, tn) + "\nrecall = ? (decimal, 2 places)", tp / (tp + fn)


@num("N5304", "S53", 1.2, H("F1 score of the model?", "मॉडल का F1 स्कोर?", "ಮಾದರಿಯ F1 ಸ್ಕೋರ್?"), "F1 = 2 P R / (P + R).", (0.006, 0.0))
def _(r):
    tp, fp, fn, tn = _cm(r)
    p, rc = tp / (tp + fp), tp / (tp + fn)
    return _cm_text(tp, fp, fn, tn) + "\nF1 = ? (decimal, 2 places)", 2 * p * rc / (p + rc)


@num("N5305", "S53", 0.6, H("Mean absolute error (MAE) of the predictions?", "प्रेडिक्शन का MAE?", "ಮುನ್ಸೂಚನೆಗಳ MAE?"), "MAE = average of |actual - predicted|.", R2)
def _(r):
    act = [r.randint(10, 50) for _ in range(4)]
    pred = [a + r.choice([-4, -2, -1, 1, 3, 5]) for a in act]
    return f"actual    = {act}\npredicted = {pred}\nMAE = ?", sum(abs(a - p) for a, p in zip(act, pred)) / 4


@num("N5306", "S53", 1.5, H("Root mean squared error (RMSE)?", "RMSE निकालिए।", "RMSE ಕಂಡುಹಿಡಿಯಿರಿ."), "RMSE = sqrt(average of squared errors).", R2)
def _(r):
    act = [r.randint(10, 50) for _ in range(4)]
    pred = [a + r.choice([-4, -2, -1, 1, 3, 5]) for a in act]
    return f"actual    = {act}\npredicted = {pred}\nRMSE = ? (2 decimals)", math.sqrt(sum((a - p) ** 2 for a, p in zip(act, pred)) / 4)


# ======================= S54 Neural networks =======================
@num("N5401", "S54", -0.2, H("Output of one ReLU neuron?", "एक ReLU न्यूरॉन का आउटपुट?", "ಒಂದು ReLU ನ್ಯೂರಾನ್ ಔಟ್‌ಪುಟ್?"), "z = w1 x1 + w2 x2 + b; ReLU(z) = max(0, z).", R2)
def _(r):
    w = [r.choice([-1, -0.5, 0.5, 1, 2]) for _ in range(2)]
    x = [r.randint(-3, 4) for _ in range(2)]
    b = r.choice([-1, 0, 0.5, 1])
    z = w[0] * x[0] + w[1] * x[1] + b
    return f"w = [{fmt(w[0])}, {fmt(w[1])}], b = {fmt(b)}\nx = {x}\nReLU(w.x + b) = ?", max(0, z)


@num("N5402", "S54", 0.4, H("One gradient descent step: new weight?", "ग्रेडिएंट डिसेंट का एक कदम: नया वज़न?", "ಗ್ರೇಡಿಯೆಂಟ್ ಡಿಸೆಂಟ್ ಒಂದು ಹೆಜ್ಜೆ: ಹೊಸ ತೂಕ?"), "w_new = w - learning_rate x gradient.", (0.006, 0.0))
def _(r):
    w, lr, g = r.choice([0.5, 1.0, -0.3, 2.0]), r.choice([0.1, 0.01, 0.05]), r.choice([-2, -0.5, 0.4, 1.5, 3])
    return f"w = {fmt(w)}\nlearning rate = {lr}\ngradient dL/dw = {fmt(g)}\nw_new = ? (3 decimals)", w - lr * g


@num("N5403", "S54", 0.8, H("How many trainable parameters in this dense layer?", "इस डेंस लेयर में कितने ट्रेन होने वाले पैरामीटर?", "ಈ ಡೆನ್ಸ್ ಲೇಯರ್‌ನಲ್ಲಿ ಎಷ್ಟು ಪ್ಯಾರಾಮೀಟರ್?"), "weights = inputs x units, plus one bias per unit.", EXACT)
def _(r):
    i, u = r.choice([4, 10, 32, 64, 128]), r.choice([8, 16, 32, 10])
    return f"Dense layer\ninputs = {i}\nunits = {u}\nparameters = ?", i * u + u


@num("N5404", "S54", 1.4, H("Convolution: output width?", "कन्वोल्यूशन: आउटपुट चौड़ाई?", "ಕನ್ವಲ್ಯೂಷನ್: ಔಟ್‌ಪುಟ್ ಅಗಲ?"), "out = (W - K + 2P) / S + 1.", EXACT)
def _(r):
    while True:
        W, K, P, S = r.choice([28, 32, 64, 224]), r.choice([3, 5]), r.choice([0, 1, 2]), r.choice([1, 2])
        if (W - K + 2 * P) % S == 0:
            break
    return f"input width = {W}\nkernel = {K}, padding = {P}, stride = {S}\noutput width = ?", (W - K + 2 * P) // S + 1


# ======================= S55 Prompt engineering =======================
@num("N5501", "S55", 0.0, H("Estimate the monthly LLM cost.", "महीने का LLM ख़र्च अनुमान लगाइए।", "ತಿಂಗಳ LLM ವೆಚ್ಚ ಅಂದಾಜು ಮಾಡಿ."), "cost = requests x tokens per request / 1000 x price per 1000 tokens.", R2)
def _(r):
    req, tok, price = r.choice([1000, 5000, 20000]), r.choice([500, 800, 1500, 2000]), r.choice([0.05, 0.1, 0.2])
    return f"requests per month = {req}\ntokens per request = {tok}\nprice = Rs {price} per 1000 tokens\ncost = ? (Rs)", req * tok / 1000 * price


# ======================= S56 Data pipelines =======================
@num("N5601", "S56", 0.3, H("Min-max scaling: scaled value?", "मिन-मैक्स स्केलिंग: स्केल किया मान?", "ಮಿನ್-ಮ್ಯಾಕ್ಸ್ ಸ್ಕೇಲಿಂಗ್: ಸ್ಕೇಲ್ ಮಾಡಿದ ಮೌಲ್ಯ?"), "x' = (x - min) / (max - min).", R2)
def _(r):
    lo, hi = r.choice([(0, 100), (10, 50), (18, 60), (100, 500)])
    x = r.randint(lo, hi)
    return f"min = {lo}, max = {hi}\nx = {x}\nscaled = ? (2 decimals)", (x - lo) / (hi - lo)


@num("N5602", "S56", 0.8, H("Standardise: z-score?", "स्टैंडर्डाइज़: z-स्कोर?", "ಸ್ಟ್ಯಾಂಡರ್ಡೈಸ್: z-ಸ್ಕೋರ್?"), "z = (x - mean) / standard deviation.", R2)
def _(r):
    m, s = r.choice([(50, 10), (60, 8), (100, 15), (25, 5)])
    x = m + r.choice([-2, -1, 1, 2, 3]) * s // 2
    return f"mean = {m}, std = {s}\nx = {x}\nz = ? (2 decimals)", (x - m) / s


# ======================= S57 Accounting basics =======================
@num("N5701", "S57", -1.0, H("Accounting equation: find the capital.", "लेखा समीकरण: पूँजी निकालिए।", "ಲೆಕ್ಕ ಸಮೀಕರಣ: ಬಂಡವಾಳ ಕಂಡುಹಿಡಿಯಿರಿ."), "Assets = Liabilities + Capital.", EXACT)
def _(r):
    a, l = r.choice([250000, 480000, 750000, 1200000]), r.choice([60000, 150000, 200000])
    return f"total assets = Rs {a}\ntotal liabilities = Rs {l}\ncapital = ? (Rs)", a - l


@num("N5702", "S57", -0.4, H("Closing cash balance?", "बंद होने वाला नकद शेष?", "ಮುಕ್ತಾಯ ನಗದು ಶಿಲ್ಕು?"), "closing = opening + receipts - payments.", EXACT)
def _(r):
    o, rc, p = r.choice([5000, 12000, 20000]), r.choice([18000, 25000, 40000]), r.choice([9000, 15000, 22000])
    return f"opening cash = Rs {o}\nreceived this week = Rs {rc}\npaid this week = Rs {p}\nclosing cash = ? (Rs)", o + rc - p


@num("N5703", "S57", 0.8, H("Straight line depreciation per year?", "सीधी रेखा मूल्यह्रास प्रति वर्ष?", "ನೇರ ರೇಖೆ ಸವಕಳಿ ವರ್ಷಕ್ಕೆ?"), "(cost - residual value) / useful life.", EXACT)
def _(r):
    c, s, n = r.choice([100000, 250000, 500000]), r.choice([10000, 20000, 50000]), r.choice([4, 5, 8, 10])
    return f"machine cost = Rs {c}\nresidual value = Rs {s}\nuseful life = {n} years\ndepreciation per year = ? (Rs)", (c - s) / n


@num("N5704", "S57", 1.4, H("Written down value (WDV) method: book value after 2 years?", "WDV पद्धति: 2 साल बाद बुक वैल्यू?", "WDV ವಿಧಾನ: 2 ವರ್ಷದ ನಂತರ ಪುಸ್ತಕ ಮೌಲ್ಯ?"), "Each year: value x (1 - rate). Twice.", (1, 0.0))
def _(r):
    c, p = r.choice([100000, 200000, 500000]), r.choice([10, 15, 20, 25])
    return f"cost = Rs {c}\nWDV rate = {p}% per year\nvalue after 2 years = ? (Rs)", c * (1 - p / 100) ** 2


# ======================= S58 Financial statements =======================
@num("N5801", "S58", -1.0, H("Gross profit?", "सकल लाभ (gross profit)?", "ಒಟ್ಟು ಲಾಭ (gross profit)?"), "gross profit = sales - cost of goods sold.", EXACT)
def _(r):
    s, c = r.choice([500000, 820000, 1200000]), r.choice([300000, 450000, 610000])
    return f"sales = Rs {s}\ncost of goods sold = Rs {c}\ngross profit = ? (Rs)", s - c


@num("N5802", "S58", -0.6, H("Working capital?", "कार्यशील पूँजी (working capital)?", "ಕಾರ್ಯ ಬಂಡವಾಳ (working capital)?"), "working capital = current assets - current liabilities.", EXACT)
def _(r):
    ca, cl = r.choice([240000, 380000, 500000]), r.choice([90000, 160000, 210000])
    return f"current assets = Rs {ca}\ncurrent liabilities = Rs {cl}\nworking capital = ? (Rs)", ca - cl


@num("N5803", "S58", -0.2, H("Net profit margin?", "शुद्ध लाभ मार्जिन?", "ನಿವ್ವಳ ಲಾಭಾಂಶ?"), "net margin % = net profit / revenue x 100.", R2)
def _(r):
    rev, np_ = r.choice([800000, 1250000, 2000000]), r.choice([40000, 90000, 150000])
    return f"revenue = Rs {rev}\nnet profit = Rs {np_}\nnet margin = ? (%, 2 decimals)", np_ / rev * 100


@num("N5804", "S58", 0.2, H("Current ratio?", "करंट रेशियो?", "ಕರೆಂಟ್ ಅನುಪಾತ?"), "current ratio = current assets / current liabilities.", R2)
def _(r):
    ca, cl = r.choice([240000, 300000, 450000]), r.choice([100000, 120000, 150000, 200000])
    return f"current assets = Rs {ca}\ncurrent liabilities = Rs {cl}\ncurrent ratio = ? (2 decimals)", ca / cl


@num("N5805", "S58", 0.6, H("Debt to equity ratio?", "डेट-इक्विटी अनुपात?", "ಸಾಲ-ಈಕ್ವಿಟಿ ಅನುಪಾತ?"), "D/E = total debt / shareholders' equity.", R2)
def _(r):
    d, e = r.choice([200000, 500000, 900000]), r.choice([400000, 500000, 600000, 1000000])
    return f"long term debt = Rs {d}\nshareholders' equity = Rs {e}\nD/E = ? (2 decimals)", d / e


@num("N5806", "S58", 0.7, H("Cost of goods sold?", "बेचे गए माल की लागत (COGS)?", "ಮಾರಾಟವಾದ ಸರಕಿನ ವೆಚ್ಚ (COGS)?"), "COGS = opening stock + purchases - closing stock.", EXACT)
def _(r):
    o, p, c = r.choice([40000, 60000, 85000]), r.choice([200000, 320000, 410000]), r.choice([30000, 55000, 70000])
    return f"opening stock = Rs {o}\npurchases = Rs {p}\nclosing stock = Rs {c}\nCOGS = ? (Rs)", o + p - c


# ======================= S59 Time value of money =======================
@num("N5901", "S59", -1.2, H("Simple interest?", "साधारण ब्याज?", "ಸರಳ ಬಡ್ಡಿ?"), "SI = P x R x T / 100.", R2)
def _(r):
    p, rt, t = r.choice([10000, 25000, 50000, 80000]), r.choice([6, 7.5, 8, 10, 12]), r.choice([1, 2, 3, 5])
    return f"principal = Rs {p}\nrate = {fmt(rt)}% per year\ntime = {t} years\nsimple interest = ? (Rs)", p * rt * t / 100


@num("N5902", "S59", -0.4, H("Rule of 72: about how many years to double?", "72 का नियम: लगभग कितने साल में दोगुना?", "72 ನಿಯಮ: ಸುಮಾರು ಎಷ್ಟು ವರ್ಷದಲ್ಲಿ ದುಪ್ಪಟ್ಟು?"), "years = 72 / rate.", R2)
def _(r):
    rt = r.choice([6, 8, 9, 12, 18])
    return f"interest = {rt}% per year, compounded\nyears to double (Rule of 72) = ?", 72 / rt


@num("N5903", "S59", -0.2, H("Compound interest: amount after n years?", "चक्रवृद्धि ब्याज: n साल बाद राशि?", "ಚಕ್ರಬಡ್ಡಿ: n ವರ್ಷದ ನಂತರ ಮೊತ್ತ?"), "A = P (1 + r/100)^n, compounded yearly.", (1, 0.0))
def _(r):
    p, rt, n = r.choice([10000, 20000, 50000]), r.choice([5, 8, 10, 12]), r.choice([2, 3])
    return f"P = Rs {p}\nr = {rt}% per year (yearly compounding)\nn = {n} years\namount = ? (Rs, nearest rupee)", p * (1 + rt / 100) ** n


@num("N5904", "S59", 0.4, H("Present value of a future amount?", "भविष्य की रकम का वर्तमान मूल्य?", "ಭವಿಷ್ಯದ ಮೊತ್ತದ ಪ್ರಸ್ತುತ ಮೌಲ್ಯ?"), "PV = FV / (1 + r)^n.", (1, 0.0))
def _(r):
    fv, rt, n = r.choice([100000, 150000, 200000]), r.choice([8, 10, 12]), r.choice([2, 3, 5])
    return f"you get Rs {fv} after {n} years\ndiscount rate = {rt}%\npresent value = ? (Rs, nearest rupee)", fv / (1 + rt / 100) ** n


def _emi(p, annual, months):
    i = annual / 1200
    return p * i * (1 + i) ** months / ((1 + i) ** months - 1)


@num("N5905", "S59", 1.0, H("Monthly EMI of the loan?", "लोन की मासिक EMI?", "ಸಾಲದ ಮಾಸಿಕ EMI?"), "EMI = P i (1+i)^n / ((1+i)^n - 1), i = annual rate / 12 / 100, n = months.", (2, 0.0))
def _(r):
    p, rt, y = r.choice([100000, 200000, 500000]), r.choice([9, 10, 12, 14]), r.choice([1, 2, 3, 5])
    return f"loan = Rs {p}\ninterest = {rt}% per year (monthly reducing)\ntenure = {y} years\nEMI = ? (Rs, nearest rupee)", _emi(p, rt, 12 * y)


@num("N5906", "S59", 1.3, H("Total interest paid over the loan?", "पूरे लोन पर कुल ब्याज?", "ಸಾಲದ ಮೇಲೆ ಒಟ್ಟು ಬಡ್ಡಿ?"), "total interest = EMI x months - principal.", (1, 0.0))
def _(r):
    p, rt, y = r.choice([100000, 200000, 300000]), r.choice([10, 12, 14]), r.choice([2, 3])
    e = round(_emi(p, rt, 12 * y))
    return f"loan = Rs {p}, tenure = {y} years\nEMI = Rs {e} per month\ntotal interest = ? (Rs)", e * 12 * y - p


@num("N5907", "S59", 1.5, H("Net present value (NPV) of the project?", "प्रोजेक्ट का NPV?", "ಯೋಜನೆಯ NPV?"), "NPV = -cost + CF1/(1+r) + CF2/(1+r)^2 + CF3/(1+r)^3.", (2, 0.0))
def _(r):
    c, cf, rt = r.choice([100000, 150000, 200000]), r.choice([45000, 60000, 80000]), r.choice([8, 10, 12])
    npv = -c + sum(cf / (1 + rt / 100) ** t for t in (1, 2, 3))
    return f"cost today = Rs {c}\ncash in = Rs {cf} at end of years 1, 2, 3\ndiscount rate = {rt}%\nNPV = ? (Rs, nearest rupee)", npv


# ======================= S60 GST =======================
@num("N6001", "S60", -1.2, H("GST amount on the invoice?", "बिल पर GST की रकम?", "ಬಿಲ್‌ನಲ್ಲಿ GST ಮೊತ್ತ?"), "GST = taxable value x rate / 100.", R2)
def _(r):
    v, rt = r.choice([1200, 4500, 8000, 15600, 25000]), r.choice([5, 18])
    return f"taxable value = Rs {v}\nGST rate = {rt}%\nGST = ? (Rs)", v * rt / 100


@num("N6002", "S60", 0.0, H("Intra-state sale: CGST amount?", "राज्य के भीतर बिक्री: CGST की रकम?", "ರಾಜ್ಯದೊಳಗಿನ ಮಾರಾಟ: CGST ಮೊತ್ತ?"), "Intra-state: GST splits equally into CGST and SGST.", R2)
def _(r):
    v, rt = r.choice([2000, 5000, 10000, 36000]), r.choice([5, 18])
    return f"sale within Karnataka\ntaxable value = Rs {v}\nGST rate = {rt}%\nCGST = ? (Rs)", v * rt / 200


@num("N6003", "S60", 0.6, H("Net GST payable after input tax credit?", "इनपुट टैक्स क्रेडिट के बाद देय GST?", "ಇನ್‌ಪುಟ್ ಟ್ಯಾಕ್ಸ್ ಕ್ರೆಡಿಟ್ ನಂತರ ಪಾವತಿಸಬೇಕಾದ GST?"), "net = GST collected on sales - GST paid on purchases.", R2)
def _(r):
    s, p, rt = r.choice([200000, 350000, 500000]), r.choice([80000, 120000, 150000]), r.choice([5, 18])
    return f"sales = Rs {s} + GST {rt}%\npurchases = Rs {p} + GST {rt}% (eligible credit)\nnet GST to pay = ? (Rs)", (s - p) * rt / 100


@num("N6004", "S60", 0.9, H("Price includes GST. What is the price before GST?", "कीमत में GST शामिल है। GST से पहले की कीमत?", "ಬೆಲೆಯಲ್ಲಿ GST ಸೇರಿದೆ. GST ಮೊದಲು ಬೆಲೆ?"), "base = total / (1 + rate/100). Do not just subtract rate% of the total.", R2)
def _(r):
    base, rt = r.choice([100, 250, 400, 1000, 1500]), r.choice([5, 18])
    total = base * (1 + rt / 100)
    return f"MRP (incl. GST) = Rs {fmt(total)}\nGST rate = {rt}%\nprice before GST = ? (Rs)", base


# ======================= S61 Banking =======================
@num("N6101", "S61", 1.2, H("Fixed deposit with quarterly compounding: maturity amount?", "तिमाही चक्रवृद्धि FD: परिपक्वता राशि?", "ತ್ರೈಮಾಸಿಕ ಚಕ್ರಬಡ್ಡಿ FD: ಮುಕ್ತಾಯ ಮೊತ್ತ?"), "A = P (1 + r/400)^(4t).", (1, 0.0))
def _(r):
    p, rt, t = r.choice([50000, 100000, 200000]), r.choice([6, 7, 7.5]), r.choice([1, 2, 3])
    return f"deposit = Rs {p}\nrate = {fmt(rt)}% per year, compounded quarterly\ntime = {t} years\nmaturity = ? (Rs, nearest rupee)", p * (1 + rt / 400) ** (4 * t)


# ----------------------------------------------------------------------------
@lru_cache
def bank():
    """All field items as bank entries (same shape as data.item_bank values)."""
    out = {}
    for iid, d in NUM.items():
        out[iid] = {"id": iid, "skill_id": d["skill_id"], "type": "predict_output", "b": d["b"],
                    "prompt": d["head"]["en"], "answer": "", "source": "field"}
    for m in data.content_mcq():
        out[m["id"]] = {"id": m["id"], "skill_id": m["skill_id"], "type": "mcq", "b": float(m["b"]),
                        "prompt": m["q"], "answer": m["answer"], "source": "field"}
    return out


@lru_cache
def _mcq_by_id():
    return {m["id"]: m for m in data.content_mcq()}


def is_field(iid):
    return iid in NUM or iid in _mcq_by_id()


def generate(iid, rng):
    """(code, canonical answer text) for a numeric item, fresh numbers each call."""
    code, ans = NUM[iid]["gen"](rng)
    return code, ans if isinstance(ans, str) else fmt(ans, 4)  # secret keeps 4 decimals


def present(item, lang, rng):
    """Returns (public payload, secret answer)."""
    iid = item["id"]
    if iid in NUM:
        d = NUM[iid]
        code, ans = generate(iid, rng)
        return {"item_id": iid, "skill_id": d["skill_id"], "kind": "predict_output",
                "head": d["head"].get(lang) or d["head"]["en"], "code": code}, ans
    m = _mcq_by_id()[iid]
    opts = [m["answer"], *m["wrong"]]
    rng.shuffle(opts)
    q = m.get(lang) if lang != "en" else None
    return {"item_id": iid, "skill_id": m["skill_id"], "kind": "mcq", "head": q or m["q"], "options": opts}, m["answer"]


def tolerance(iid):
    """[abs, rel] for numeric field items, "bin" for binary strings, None for exact text match."""
    d = NUM.get(iid)
    if not d:
        return None
    return "bin" if d["tol"] == "bin8" else list(d["tol"])


def explain(iid):
    if iid in NUM:
        return NUM[iid]["why"]
    m = _mcq_by_id().get(iid)
    return m["why"] if m else None
