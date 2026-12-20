// Experiment lab component catalogue: one entry per component type, values come from presets set in the Inspector.
// Ported from the team's reference canvas: github.com/nileshpatil6/hackgenesis, canvas/src/data/componentLibrary.ts
// (the same groups and variations, regrouped so each variation is a preset of its component type).
//  - solver types (resistor, LED, acid, spring ...) are parts our deterministic simulator computes (PARTS in library.js);
//  - concept types (transistor, lens, qubit ...) are placed as type 'item': wired, labelled and explained by the assistant.
//    The backend models some of them (qubit gates, heat flow, gas laws, chemistry safety) in canvas_lab.py.
// Text is [en, hi, kn]; a plain string (values, model numbers, formulas) is the same in every language.

export const LAB_FIELDS = [
  { id: 'electronics', icon: 'Zap' }, { id: 'chemistry', icon: 'FlaskConical' }, { id: 'physics', icon: 'Orbit' },
  { id: 'thermo', icon: 'Thermometer' }, { id: 'coding', icon: 'Code' }, { id: 'math', icon: 'Sigma' },
  { id: 'biology', icon: 'Dna' }, { id: 'quantum', icon: 'Atom' },
]
export const MORE_FIELDS = ['electrical', 'ai', 'finance', 'law']

const TYPES = []
// solver type: name comes from lab.part.<type>; concept type: name given here
const S = (type, field, icon, desc, presets = []) => TYPES.push({ id: type, field, icon, desc, type, presets })
const C = (id, field, icon, name, desc, base, presets = []) => TYPES.push({ id, field, icon, name, desc, type: 'item', base, presets })

// ---------------- electronics ----------------
S('battery', 'electronics', 'Battery', ['DC voltage source', 'DC वोल्टेज स्रोत', 'DC ವೋಲ್ಟೇಜ್ ಮೂಲ'],
  [['1.5 V', { volts: 1.5 }], ['3.7 V Li-ion', { volts: 3.7 }], ['5 V USB', { volts: 5 }], ['9 V', { volts: 9 }], ['12 V', { volts: 12 }], ['24 V', { volts: 24 }]])
S('resistor', 'electronics', 'Spline', ['Limits current: V = I R', 'करंट सीमित करता है: V = I R', 'ಕರೆಂಟ್ ಮಿತಿಗೊಳಿಸುತ್ತದೆ: V = I R'],
  [['10 ohm', { ohms: 10 }], ['100 ohm', { ohms: 100 }], ['220 ohm', { ohms: 220 }], ['330 ohm', { ohms: 330 }], ['470 ohm', { ohms: 470 }], ['1 kohm', { ohms: 1000 }],
   ['4.7 kohm', { ohms: 4700 }], ['10 kohm', { ohms: 10000 }], ['100 kohm', { ohms: 100000 }], ['1 Mohm', { ohms: 1000000 }]])
S('led', 'electronics', 'Lightbulb', ['Glows when current flows forward', 'आगे करंट बहने पर जलता है', 'ಮುಂದಕ್ಕೆ ಕರೆಂಟ್ ಹರಿದಾಗ ಬೆಳಗುತ್ತದೆ'],
  [[['Red', 'लाल', 'ಕೆಂಪು'], { color: 'red', vf: 2 }], [['Green', 'हरा', 'ಹಸಿರು'], { color: 'green', vf: 2.2 }], [['Blue', 'नीला', 'ನೀಲಿ'], { color: 'blue', vf: 3.2 }], [['White', 'सफ़ेद', 'ಬಿಳಿ'], { color: 'white', vf: 3.2 }]])
S('capacitor', 'electronics', 'Pause', ['Stores charge, RC sets the time', 'आवेश जमा करता है, RC समय तय करता है', 'ಆವೇಶ ಸಂಗ್ರಹಿಸುತ್ತದೆ, RC ಸಮಯ ನಿರ್ಧರಿಸುತ್ತದೆ'],
  [['100 pF', { uF: 0.0001 }], ['10 nF', { uF: 0.01 }], ['100 nF', { uF: 0.1 }], ['1 uF', { uF: 1 }], ['10 uF', { uF: 10 }], ['100 uF', { uF: 100 }], ['1000 uF', { uF: 1000 }]])
S('switch', 'electronics', 'ToggleRight', ['Opens or closes the loop', 'लूप खोलता या बंद करता है', 'ಲೂಪ್ ತೆರೆಯುತ್ತದೆ ಅಥವಾ ಮುಚ್ಚುತ್ತದೆ'])
S('ammeter', 'electronics', 'Gauge', ['Measures current in series', 'श्रेणी में करंट मापता है', 'ಸರಣಿಯಲ್ಲಿ ಕರೆಂಟ್ ಅಳೆಯುತ್ತದೆ'])
S('voltmeter', 'electronics', 'Activity', ['Measures voltage across a part', 'पुर्ज़े के आर-पार वोल्टेज मापता है', 'ಭಾಗದ ಅಡ್ಡಲಾಗಿ ವೋಲ್ಟೇಜ್ ಅಳೆಯುತ್ತದೆ'])
S('ground', 'electronics', 'ArrowDown', ['Return path to battery minus', 'बैटरी माइनस तक वापसी रास्ता', 'ಬ್ಯಾಟರಿ ಮೈನಸ್‌ಗೆ ಹಿಂದಿರುಗುವ ದಾರಿ'])
S('and', 'electronics', 'Cpu', ['Output 1 only if both inputs are 1', 'दोनों इनपुट 1 हों तभी आउटपुट 1', 'ಎರಡೂ ಇನ್‌ಪುಟ್ 1 ಆದರೆ ಮಾತ್ರ ಔಟ್‌ಪುಟ್ 1'])
S('or', 'electronics', 'Cpu', ['Output 1 if any input is 1', 'कोई भी इनपुट 1 हो तो आउटपुट 1', 'ಯಾವುದೇ ಇನ್‌ಪುಟ್ 1 ಆದರೆ ಔಟ್‌ಪುಟ್ 1'])
S('not', 'electronics', 'Cpu', ['Flips 0 and 1', '0 और 1 को उलटता है', '0 ಮತ್ತು 1 ಅನ್ನು ತಿರುಗಿಸುತ್ತದೆ'])
C('inductor', 'electronics', 'Magnet', ['Inductor', 'प्रेरक', 'ಇಂಡಕ್ಟರ್'], ['Resists changes in current', 'करंट के बदलाव का विरोध करता है', 'ಕರೆಂಟ್ ಬದಲಾವಣೆಯನ್ನು ವಿರೋಧಿಸುತ್ತದೆ'], { henry: 0.001 },
  [['1 uH', { henry: 0.000001 }], ['100 uH', { henry: 0.0001 }], ['1 mH', { henry: 0.001 }], ['10 mH', { henry: 0.01 }], ['100 mH', { henry: 0.1 }]])
C('diode', 'electronics', 'ChevronsRight', ['Diode', 'डायोड', 'ಡಯೋಡ್'], ['Lets current flow one way only', 'करंट को एक ही दिशा में जाने देता है', 'ಕರೆಂಟ್ ಒಂದೇ ದಿಕ್ಕಿನಲ್ಲಿ ಹರಿಯಲು ಬಿಡುತ್ತದೆ'], { model: '1N4007' },
  [['1N4148', { model: '1N4148' }], ['1N4007', { model: '1N4007' }], ['Schottky', { model: 'Schottky' }], ['Zener 5 V', { model: 'Zener', volts: 5 }], ['Zener 12 V', { model: 'Zener', volts: 12 }]])
C('transistor', 'electronics', 'Cpu', ['Transistor', 'ट्रांजिस्टर', 'ಟ್ರಾನ್ಸಿಸ್ಟರ್'], ['Switches or amplifies a signal', 'सिग्नल को स्विच या बड़ा करता है', 'ಸಿಗ್ನಲ್ ಸ್ವಿಚ್ ಅಥವಾ ವರ್ಧಿಸುತ್ತದೆ'], { model: 'BC547' },
  [['NPN 2N2222', { model: '2N2222' }], ['NPN BC547', { model: 'BC547' }], ['PNP 2N2907', { model: '2N2907' }], ['PNP BC557', { model: 'BC557' }], ['MOSFET N', { model: 'MOSFET N' }], ['MOSFET P', { model: 'MOSFET P' }], ['JFET N', { model: 'JFET N' }]])
C('chip', 'electronics', 'Microchip', ['Chip (IC)', 'चिप (IC)', 'ಚಿಪ್ (IC)'], ['Timer, op-amp, regulator or logic chip', 'टाइमर, ऑप-एम्प, रेगुलेटर या लॉजिक चिप', 'ಟೈಮರ್, ಆಪ್-ಆಂಪ್, ರೆಗ್ಯುಲೇಟರ್ ಅಥವಾ ಲಾಜಿಕ್ ಚಿಪ್'], { model: '555' },
  [['555 timer', { model: '555' }], ['741 op-amp', { model: '741' }], ['7805 5 V', { model: '7805', volts: 5 }], ['7812 12 V', { model: '7812', volts: 12 }], ['NAND 7400', { model: '7400' }], ['NOR 7402', { model: '7402' }], ['XOR 7486', { model: '7486' }]])
C('mcu', 'electronics', 'CircuitBoard', ['Microcontroller', 'माइक्रोकंट्रोलर', 'ಮೈಕ್ರೋಕಂಟ್ರೋಲರ್'], ['Small computer that runs your code', 'छोटा कंप्यूटर जो आपका कोड चलाता है', 'ನಿಮ್ಮ ಕೋಡ್ ಓಡಿಸುವ ಸಣ್ಣ ಕಂಪ್ಯೂಟರ್'], { model: 'Arduino Uno' },
  [['Arduino Uno', { model: 'Arduino Uno' }], ['Raspberry Pi', { model: 'Raspberry Pi' }], ['ESP32', { model: 'ESP32' }]])
C('sensor', 'electronics', 'Radar', ['Sensor', 'सेंसर', 'ಸೆನ್ಸರ್'], ['Turns light, heat or motion into a signal', 'रोशनी, गर्मी या हलचल को सिग्नल में बदलता है', 'ಬೆಳಕು, ಶಾಖ ಅಥವಾ ಚಲನೆಯನ್ನು ಸಿಗ್ನಲ್ ಆಗಿಸುತ್ತದೆ'], { model: 'LDR' },
  [['DHT11', { model: 'DHT11', senses: 'temperature' }], ['BMP180', { model: 'BMP180', senses: 'pressure' }], ['LDR', { model: 'LDR', senses: 'light' }], ['HC-SR04', { model: 'HC-SR04', senses: 'distance' }],
   ['PIR', { model: 'PIR', senses: 'motion' }], ['MQ-2', { model: 'MQ-2', senses: 'gas' }], ['MPU6050', { model: 'MPU6050', senses: 'acceleration' }], ['Hall', { model: 'Hall', senses: 'magnetic field' }]])
C('display', 'electronics', 'Monitor', ['Display', 'डिस्प्ले', 'ಡಿಸ್‌ಪ್ಲೇ'], ['Shows numbers or text', 'अंक या पाठ दिखाता है', 'ಅಂಕೆ ಅಥವಾ ಪಠ್ಯ ತೋರಿಸುತ್ತದೆ'], { model: 'LCD 16x2' },
  [['7-segment', { model: '7-segment' }], ['LCD 16x2', { model: 'LCD 16x2' }], ['OLED 128x64', { model: 'OLED 128x64' }], ['LED matrix 8x8', { model: 'LED matrix 8x8' }]])

// ---------------- electrical (kept from the existing lab) ----------------
S('ac', 'electrical', 'Waves', ['Mains AC supply', 'मेन AC सप्लाई', 'ಮುಖ್ಯ AC ಪೂರೈಕೆ'], [['230 V 50 Hz', { vrms: 230, hz: 50 }], ['120 V 60 Hz', { vrms: 120, hz: 60 }]])
S('transformer', 'electrical', 'Magnet', ['Steps voltage up or down', 'वोल्टेज घटाता या बढ़ाता है', 'ವೋಲ್ಟೇಜ್ ಏರಿಸುತ್ತದೆ ಅಥವಾ ಇಳಿಸುತ್ತದೆ'])
S('motor', 'electrical', 'Fan', ['Turns current into motion', 'करंट को गति में बदलता है', 'ಕರೆಂಟ್ ಅನ್ನು ಚಲನೆಯಾಗಿಸುತ್ತದೆ'])
S('fuse', 'electrical', 'ShieldAlert', ['Melts when current is too high', 'ज़्यादा करंट पर पिघल जाता है', 'ಹೆಚ್ಚು ಕರೆಂಟ್‌ಗೆ ಕರಗುತ್ತದೆ'], [['1 A', { amps: 1 }], ['3 A', { amps: 3 }], ['5 A', { amps: 5 }], ['13 A', { amps: 13 }]])

// ---------------- chemistry ----------------
S('acid', 'chemistry', 'FlaskConical', ['Gives H+ ions, pH below 7', 'H+ आयन देता है, pH 7 से कम', 'H+ ಅಯಾನು ನೀಡುತ್ತದೆ, pH 7 ಕ್ಕಿಂತ ಕಡಿಮೆ'],
  [['HCl', { kind: 'HCl' }], ['H2SO4', { kind: 'H2SO4' }], ['HNO3', { kind: 'HNO3' }], ['CH3COOH', { kind: 'CH3COOH' }]])
S('base', 'chemistry', 'FlaskRound', ['Gives OH- ions, pH above 7', 'OH- आयन देता है, pH 7 से ज़्यादा', 'OH- ಅಯಾನು ನೀಡುತ್ತದೆ, pH 7 ಕ್ಕಿಂತ ಹೆಚ್ಚು'],
  [['NaOH', { kind: 'NaOH' }], ['KOH', { kind: 'KOH' }], ['Ca(OH)2', { kind: 'Ca(OH)2' }], ['NH3', { kind: 'NH3' }]])
S('water', 'chemistry', 'Droplets', ['Dilutes the mix', 'मिश्रण को पतला करता है', 'ಮಿಶ್ರಣವನ್ನು ದುರ್ಬಲಗೊಳಿಸುತ್ತದೆ'], [['50 mL', { ml: 50 }], ['100 mL', { ml: 100 }]])
S('beaker', 'chemistry', 'Pipette', ['Where the mixing happens', 'जहाँ मिश्रण होता है', 'ಮಿಶ್ರಣ ನಡೆಯುವ ಸ್ಥಳ'])
S('indicator', 'chemistry', 'Droplet', ['Changes colour with pH', 'pH के साथ रंग बदलता है', 'pH ಜೊತೆ ಬಣ್ಣ ಬದಲಿಸುತ್ತದೆ'])
S('heat', 'chemistry', 'Flame', ['Thermometer for the reaction heat', 'प्रतिक्रिया की गर्मी का थर्मामीटर', 'ಕ್ರಿಯೆಯ ಶಾಖಕ್ಕೆ ಥರ್ಮಾಮೀಟರ್'])
const EL = [['H', 1, 'Hydrogen', 'हाइड्रोजन', 'ಹೈಡ್ರೋಜನ್'], ['C', 6, 'Carbon', 'कार्बन', 'ಇಂಗಾಲ'], ['N', 7, 'Nitrogen', 'नाइट्रोजन', 'ಸಾರಜನಕ'],
  ['O', 8, 'Oxygen', 'ऑक्सीजन', 'ಆಮ್ಲಜನಕ'], ['Na', 11, 'Sodium', 'सोडियम', 'ಸೋಡಿಯಂ'], ['Mg', 12, 'Magnesium', 'मैग्नीशियम', 'ಮೆಗ್ನೀಸಿಯಂ'],
  ['Al', 13, 'Aluminium', 'एल्युमिनियम', 'ಅಲ್ಯೂಮಿನಿಯಂ'], ['S', 16, 'Sulfur', 'गंधक', 'ಗಂಧಕ'], ['Cl', 17, 'Chlorine', 'क्लोरीन', 'ಕ್ಲೋರಿನ್'],
  ['K', 19, 'Potassium', 'पोटैशियम', 'ಪೊಟ್ಯಾಸಿಯಂ'], ['Ca', 20, 'Calcium', 'कैल्शियम', 'ಕ್ಯಾಲ್ಸಿಯಂ'], ['Fe', 26, 'Iron', 'लोहा', 'ಕಬ್ಬಿಣ'],
  ['Cu', 29, 'Copper', 'तांबा', 'ತಾಮ್ರ'], ['Zn', 30, 'Zinc', 'जस्ता', 'ಸತು'], ['Ag', 47, 'Silver', 'चांदी', 'ಬೆಳ್ಳಿ'], ['Au', 79, 'Gold', 'सोना', 'ಚಿನ್ನ']]
C('element', 'chemistry', 'Atom', ['Element', 'तत्व', 'ಧಾತು'], ['One kind of atom', 'एक ही तरह के परमाणु', 'ಒಂದೇ ರೀತಿಯ ಪರಮಾಣು'], { symbol: 'Na', z: 11 },
  EL.map(([s, z, en, hi, kn]) => [[`${en} ${s}`, `${hi} ${s}`, `${kn} ${s}`], { symbol: s, z }]))
C('salt', 'chemistry', 'Gem', ['Salt', 'लवण', 'ಲವಣ'], ['Ionic compound from an acid and a base', 'अम्ल और क्षार से बना आयनिक यौगिक', 'ಆಮ್ಲ ಮತ್ತು ಪ್ರತ್ಯಾಮ್ಲದಿಂದ ಆದ ಅಯಾನಿಕ ಸಂಯುಕ್ತ'], { formula: 'NaCl' },
  ['NaCl', 'KCl', 'CaCl2', 'MgSO4', 'CuSO4', 'AgNO3', 'BaCl2', 'Na2CO3'].map(f => [f, { formula: f }]))
C('organic', 'chemistry', 'Hexagon', ['Organic compound', 'कार्बनिक यौगिक', 'ಸಾವಯವ ಸಂಯುಕ್ತ'], ['Carbon based: fuels, alcohols, sugars', 'कार्बन आधारित: ईंधन, अल्कोहल, शर्करा', 'ಇಂಗಾಲ ಆಧಾರಿತ: ಇಂಧನ, ಆಲ್ಕೋಹಾಲ್, ಸಕ್ಕರೆ'], { formula: 'C2H5OH' },
  [['Methane CH4', { formula: 'CH4' }], ['Propane C3H8', { formula: 'C3H8' }], ['Ethene C2H4', { formula: 'C2H4' }], ['Benzene C6H6', { formula: 'C6H6' }], ['Ethanol C2H5OH', { formula: 'C2H5OH' }],
   ['Methanol CH3OH', { formula: 'CH3OH' }], ['Acetone C3H6O', { formula: 'C3H6O' }], ['Glucose C6H12O6', { formula: 'C6H12O6' }]])
C('weakacid', 'chemistry', 'FlaskConical', ['Other acid', 'अन्य अम्ल', 'ಇತರ ಆಮ್ಲ'], ['Citric, phosphoric or carbonic acid', 'साइट्रिक, फॉस्फोरिक या कार्बोनिक अम्ल', 'ಸಿಟ್ರಿಕ್, ಫಾಸ್ಫಾರಿಕ್ ಅಥವಾ ಕಾರ್ಬೊನಿಕ್ ಆಮ್ಲ'], { formula: 'C6H8O7', pH: 3 },
  [['C6H8O7', { formula: 'C6H8O7', pH: 3 }], ['H3PO4', { formula: 'H3PO4', pH: 2 }], ['H2CO3', { formula: 'H2CO3', pH: 4 }]])
C('burner', 'chemistry', 'Flame', ['Bunsen burner', 'बुन्सेन बर्नर', 'ಬನ್ಸೆನ್ ಬರ್ನರ್'], ['Open flame up to 1500 C', '1500 C तक खुली लौ', '1500 C ವರೆಗೆ ತೆರೆದ ಜ್ವಾಲೆ'], { kind: 'burner', maxC: 1500 })
C('hotplate', 'chemistry', 'CookingPot', ['Hot plate', 'हॉट प्लेट', 'ಹಾಟ್ ಪ್ಲೇಟ್'], ['Flameless heater up to 400 C', '400 C तक बिना लौ का हीटर', '400 C ವರೆಗೆ ಜ್ವಾಲೆಯಿಲ್ಲದ ಹೀಟರ್'], { kind: 'heater', maxC: 400 })
C('glass', 'chemistry', 'TestTube', ['Glassware', 'कांच के बर्तन', 'ಗಾಜಿನ ಪಾತ್ರೆ'], ['Flask, test tube, burette or pipette', 'फ्लास्क, परखनली, ब्यूरेट या पिपेट', 'ಫ್ಲಾಸ್ಕ್, ಪರೀಕ್ಷಾ ನಳಿಕೆ, ಬ್ಯೂರೆಟ್ ಅಥವಾ ಪಿಪೆಟ್'], { kind: 'flask' },
  [[['Flask', 'फ्लास्क', 'ಫ್ಲಾಸ್ಕ್'], { kind: 'flask' }], [['Test tube', 'परखनली', 'ಪರೀಕ್ಷಾ ನಳಿಕೆ'], { kind: 'test_tube' }], [['Burette', 'ब्यूरेट', 'ಬ್ಯೂರೆಟ್'], { kind: 'burette' }], [['Pipette', 'पिपेट', 'ಪಿಪೆಟ್'], { kind: 'pipette' }]])
C('phmeter', 'chemistry', 'Gauge', ['pH meter', 'pH मीटर', 'pH ಮೀಟರ್'], ['Reads pH directly', 'pH सीधे पढ़ता है', 'pH ನೇರವಾಗಿ ಓದುತ್ತದೆ'], { kind: 'ph_meter' })

// ---------------- physics ----------------
S('mass', 'physics', 'Weight', ['Hangs from a spring', 'स्प्रिंग से लटकता है', 'ಸ್ಪ್ರಿಂಗ್‌ನಿಂದ ತೂಗುತ್ತದೆ'], [['0.5 kg', { kg: 0.5 }], ['1 kg', { kg: 1 }], ['5 kg', { kg: 5 }], ['10 kg', { kg: 10 }]])
S('spring', 'physics', 'Spline', ['Stretches in proportion to force', 'बल के अनुपात में खिंचता है', 'ಬಲಕ್ಕೆ ಅನುಪಾತದಲ್ಲಿ ಹಿಗ್ಗುತ್ತದೆ'], [['k = 20', { k: 20 }], ['k = 100', { k: 100 }], ['k = 500', { k: 500 }]])
S('gravity', 'physics', 'ArrowDown', ['Pulls masses down', 'द्रव्यमान को नीचे खींचता है', 'ದ್ರವ್ಯರಾಶಿಯನ್ನು ಕೆಳಗೆ ಎಳೆಯುತ್ತದೆ'], [[['Earth', 'पृथ्वी', 'ಭೂಮಿ'], { g: 9.81 }], [['Moon', 'चंद्रमा', 'ಚಂದ್ರ'], { g: 1.62 }], [['Mars', 'मंगल', 'ಮಂಗಳ'], { g: 3.71 }]])
C('pendulum', 'physics', 'Clock', ['Pendulum', 'लोलक', 'ಲೋಲಕ'], ['Swings with period 2 pi sqrt(L / g)', '2 pi sqrt(L / g) आवर्त से झूलता है', '2 pi sqrt(L / g) ಆವರ್ತದಲ್ಲಿ ತೂಗುತ್ತದೆ'], { length: 1 },
  [['0.25 m', { length: 0.25 }], ['1 m', { length: 1 }], ['2 m', { length: 2 }]])
C('force', 'physics', 'MoveRight', ['Force', 'बल', 'ಬಲ'], ['A push or a pull in newtons', 'न्यूटन में धक्का या खिंचाव', 'ನ್ಯೂಟನ್‌ನಲ್ಲಿ ತಳ್ಳು ಅಥವಾ ಎಳೆತ'], { newton: 10 },
  [['10 N', { newton: 10 }], ['50 N', { newton: 50 }], ['100 N', { newton: 100 }], [['Friction', 'घर्षण', 'ಘರ್ಷಣೆ'], { kind: 'friction' }], [['Tension', 'तनाव', 'ಸೆಳೆತ'], { kind: 'tension' }]])
C('machine', 'physics', 'Cog', ['Simple machine', 'सरल मशीन', 'ಸರಳ ಯಂತ್ರ'], ['Pulley, lever, incline or wheel', 'घिरनी, उत्तोलक, ढलान या पहिया', 'ರಾಟೆ, ಸನ್ನೆ, ಇಳಿಜಾರು ಅಥವಾ ಚಕ್ರ'], { kind: 'lever' },
  [[['Pulley', 'घिरनी', 'ರಾಟೆ'], { kind: 'pulley' }], [['Lever', 'उत्तोलक', 'ಸನ್ನೆ'], { kind: 'lever' }], [['Incline 30 deg', 'ढलान 30 deg', 'ಇಳಿಜಾರು 30 deg'], { kind: 'incline', angle: 30 }],
   [['Incline 45 deg', 'ढलान 45 deg', 'ಇಳಿಜಾರು 45 deg'], { kind: 'incline', angle: 45 }], [['Wheel and axle', 'पहिया और धुरी', 'ಚಕ್ರ ಮತ್ತು ಅಚ್ಚು'], { kind: 'wheel_axle' }]])
C('lens', 'physics', 'Eye', ['Lens', 'लेंस', 'ಮಸೂರ'], ['Bends light to a focus', 'प्रकाश को फोकस पर मोड़ता है', 'ಬೆಳಕನ್ನು ಕೇಂದ್ರಕ್ಕೆ ಬಾಗಿಸುತ್ತದೆ'], { kind: 'convex', focalCm: 10 },
  [[['Convex 10 cm', 'उत्तल 10 cm', 'ಪೀನ 10 cm'], { kind: 'convex', focalCm: 10 }], [['Convex 20 cm', 'उत्तल 20 cm', 'ಪೀನ 20 cm'], { kind: 'convex', focalCm: 20 }], [['Concave -10 cm', 'अवतल -10 cm', 'ನಿಮ್ನ -10 cm'], { kind: 'concave', focalCm: -10 }]])
C('mirror', 'physics', 'FlipHorizontal', ['Mirror', 'दर्पण', 'ಕನ್ನಡಿ'], ['Reflects light', 'प्रकाश परावर्तित करता है', 'ಬೆಳಕನ್ನು ಪ್ರತಿಫಲಿಸುತ್ತದೆ'], { shape: 'plane' },
  [[['Plane', 'समतल', 'ಸಮತಲ'], { shape: 'plane' }], [['Concave', 'अवतल', 'ನಿಮ್ನ'], { shape: 'concave' }], [['Convex', 'उत्तल', 'ಪೀನ'], { shape: 'convex' }]])
C('prism', 'physics', 'Triangle', ['Prism', 'प्रिज़्म', 'ಪಟ್ಟಕ'], ['Splits white light into colours', 'सफ़ेद प्रकाश को रंगों में बांटता है', 'ಬಿಳಿ ಬೆಳಕನ್ನು ಬಣ್ಣಗಳಾಗಿ ಒಡೆಯುತ್ತದೆ'], { angle: 60, n: 1.5 })
C('light', 'physics', 'Sun', ['Light source', 'प्रकाश स्रोत', 'ಬೆಳಕಿನ ಮೂಲ'], ['White, coloured or laser light', 'सफ़ेद, रंगीन या लेज़र प्रकाश', 'ಬಿಳಿ, ಬಣ್ಣದ ಅಥವಾ ಲೇಸರ್ ಬೆಳಕು'], { kind: 'white' },
  [[['White', 'सफ़ेद', 'ಬಿಳಿ'], { kind: 'white' }], [['Red 650 nm', 'लाल 650 nm', 'ಕೆಂಪು 650 nm'], { kind: 'red', nm: 650 }], [['Blue 450 nm', 'नीला 450 nm', 'ನೀಲಿ 450 nm'], { kind: 'blue', nm: 450 }], [['Laser 650 nm', 'लेज़र 650 nm', 'ಲೇಸರ್ 650 nm'], { kind: 'laser', nm: 650 }]])
C('wave', 'physics', 'AudioWaveform', ['Wave', 'तरंग', 'ಅಲೆ'], ['Sound or electromagnetic wave', 'ध्वनि या विद्युतचुंबकीय तरंग', 'ಶಬ್ದ ಅಥವಾ ವಿದ್ಯುತ್ಕಾಂತೀಯ ಅಲೆ'], { kind: 'sound', hz: 440 },
  [[['Sound 440 Hz', 'ध्वनि 440 Hz', 'ಶಬ್ದ 440 Hz'], { kind: 'sound', hz: 440 }], [['FM radio', 'FM रेडियो', 'FM ರೇಡಿಯೋ'], { kind: 'radio', hz: 1e8 }], [['Microwave', 'माइक्रोवेव', 'ಮೈಕ್ರೋವೇವ್'], { kind: 'microwave', m: 0.01 }],
   [['X-ray', 'एक्स-रे', 'ಎಕ್ಸ್-ರೇ'], { kind: 'xray', m: 1e-10 }]])

// ---------------- thermodynamics ----------------
C('heatsrc', 'thermo', 'Flame', ['Heat source', 'ऊष्मा स्रोत', 'ಶಾಖ ಮೂಲ'], ['Hot body at a fixed temperature', 'तय तापमान पर गर्म वस्तु', 'ನಿಗದಿತ ತಾಪಮಾನದ ಬಿಸಿ ವಸ್ತು'], { kind: 'source', tempC: 100 },
  [['100 C', { tempC: 100 }], ['500 C', { tempC: 500 }]])
C('icebath', 'thermo', 'Snowflake', ['Ice bath', 'बर्फ़ स्नान', 'ಮಂಜುಗಡ್ಡೆ ಸ್ನಾನ'], ['Cold sink at 0 C', '0 C पर ठंडा सिंक', '0 C ಯಲ್ಲಿ ತಣ್ಣನೆಯ ಸಿಂಕ್'], { kind: 'sink', tempC: 0 })
C('conductor', 'thermo', 'Minus', ['Heat conductor', 'ऊष्मा चालक', 'ಶಾಖ ವಾಹಕ'], ['Copper bar that carries heat fast', 'तांबे की छड़ जो जल्दी गर्मी ले जाती है', 'ಶಾಖವನ್ನು ವೇಗವಾಗಿ ಸಾಗಿಸುವ ತಾಮ್ರದ ಸರಳು'], { kind: 'conductor', material: 'copper' })
C('insulator', 'thermo', 'Square', ['Insulator', 'कुचालक', 'ಅವಾಹಕ'], ['Slows heat flow a lot', 'गर्मी का बहाव बहुत धीमा करता है', 'ಶಾಖದ ಹರಿವನ್ನು ತುಂಬಾ ನಿಧಾನಗೊಳಿಸುತ್ತದೆ'], { kind: 'insulator' })
C('gas', 'thermo', 'Wind', ['Ideal gas', 'आदर्श गैस', 'ಆದರ್ಶ ಅನಿಲ'], ['Follows PV = nRT', 'PV = nRT का पालन करती है', 'PV = nRT ಅನುಸರಿಸುತ್ತದೆ'], { kind: 'gas', liters: 1, tempC: 25 })
C('piston', 'thermo', 'ArrowUpDown', ['Piston', 'पिस्टन', 'ಪಿಸ್ಟನ್'], ['Lets a gas expand at constant pressure', 'गैस को स्थिर दबाव पर फैलने देता है', 'ಸ್ಥಿರ ಒತ್ತಡದಲ್ಲಿ ಅನಿಲ ಹಿಗ್ಗಲು ಬಿಡುತ್ತದೆ'], { kind: 'piston' })
C('body', 'thermo', 'Box', ['Thermal body', 'ऊष्मीय वस्तु', 'ಉಷ್ಣ ವಸ್ತು'], ['Mass that stores heat: Q = m c dT', 'गर्मी जमा करने वाला द्रव्यमान: Q = m c dT', 'ಶಾಖ ಸಂಗ್ರಹಿಸುವ ದ್ರವ್ಯರಾಶಿ: Q = m c dT'], { kind: 'body', material: 'water', kg: 1, tempC: 25 },
  [[['Water 1 kg', 'पानी 1 kg', 'ನೀರು 1 kg'], { material: 'water', kg: 1 }], [['Iron 1 kg', 'लोहा 1 kg', 'ಕಬ್ಬಿಣ 1 kg'], { material: 'iron', kg: 1 }]])

// ---------------- coding ----------------
S('var', 'coding', 'Variable', ['Holds a value', 'एक मान रखता है', 'ಒಂದು ಮೌಲ್ಯ ಹಿಡಿಯುತ್ತದೆ'])
S('add', 'coding', 'Plus', ['Adds to a variable', 'चर में जोड़ता है', 'ಚರಕ್ಕೆ ಸೇರಿಸುತ್ತದೆ'])
S('loop', 'coding', 'Repeat', ['Repeats a block', 'एक ब्लॉक दोहराता है', 'ಒಂದು ಬ್ಲಾಕ್ ಪುನರಾವರ್ತಿಸುತ್ತದೆ'])
S('if', 'coding', 'GitBranch', ['Runs a block when true', 'सही होने पर ब्लॉक चलाता है', 'ಸರಿಯಾದಾಗ ಬ್ಲಾಕ್ ಓಡಿಸುತ್ತದೆ'])
S('print', 'coding', 'Printer', ['Shows a value', 'एक मान दिखाता है', 'ಒಂದು ಮೌಲ್ಯ ತೋರಿಸುತ್ತದೆ'])
C('logic', 'coding', 'Binary', ['Logic operator', 'तार्किक ऑपरेटर', 'ತಾರ್ಕಿಕ ಆಪರೇಟರ್'], ['AND, OR, NOT, XOR on true and false', 'सही और गलत पर AND, OR, NOT, XOR', 'ಸರಿ ಮತ್ತು ತಪ್ಪಿನ ಮೇಲೆ AND, OR, NOT, XOR'], { op: 'AND' },
  ['AND', 'OR', 'NOT', 'XOR', 'NAND', 'NOR'].map(o => [o, { op: o }]))
C('arith', 'coding', 'Calculator', ['Arithmetic', 'अंकगणित', 'ಅಂಕಗಣಿತ'], ['+, -, *, /, %, power, sqrt', '+, -, *, /, %, घात, sqrt', '+, -, *, /, %, ಘಾತ, sqrt'], { op: '+' },
  ['+', '-', '*', '/', '%', '^', 'sqrt'].map(o => [o, { op: o }]))
C('compare', 'coding', 'Equal', ['Compare', 'तुलना', 'ಹೋಲಿಕೆ'], ['Checks ==, !=, <, >', '==, !=, <, > जाँचता है', '==, !=, <, > ಪರಿಶೀಲಿಸುತ್ತದೆ'], { op: '==' },
  ['==', '!=', '>', '<', '>=', '<='].map(o => [o, { op: o }]))
C('while', 'coding', 'RefreshCw', ['While loop', 'while लूप', 'while ಲೂಪ್'], ['Repeats while a condition holds', 'शर्त सही रहने तक दोहराता है', 'ಷರತ್ತು ಸರಿ ಇರುವವರೆಗೆ ಪುನರಾವರ್ತಿಸುತ್ತದೆ'], { cond: 'x < 10' })
C('data', 'coding', 'Braces', ['Data value', 'डेटा मान', 'ಡೇಟಾ ಮೌಲ್ಯ'], ['Text, true or false, list or object', 'पाठ, सही-गलत, सूची या ऑब्जेक्ट', 'ಪಠ್ಯ, ಸರಿ-ತಪ್ಪು, ಪಟ್ಟಿ ಅಥವಾ ಆಬ್ಜೆಕ್ಟ್'], { kind: 'list' },
  [['"text"', { kind: 'string' }], ['true / false', { kind: 'boolean' }], ['[list]', { kind: 'list' }], ['{object}', { kind: 'object' }]])
C('func', 'coding', 'SquareCode', ['Built-in function', 'अंतर्निहित फ़ंक्शन', 'ಅಂತರ್ನಿರ್ಮಿತ ಫಂಕ್ಷನ್'], ['random, map, filter, reduce, sort', 'random, map, filter, reduce, sort', 'random, map, filter, reduce, sort'], { name: 'sort' },
  ['random', 'map', 'filter', 'reduce', 'sort'].map(o => [o, { name: o }]))

// ---------------- maths ----------------
S('fx', 'math', 'SquareFunction', ['A formula in x to plot', 'प्लॉट करने के लिए x का सूत्र', 'ಪ್ಲಾಟ್ ಮಾಡಲು x ನ ಸೂತ್ರ'],
  ['a * sin(x)', 'sin(x)', 'cos(x)', 'tan(x)', 'log(x)', 'ln(x)', 'exp(x)', 'abs(x)', 'floor(x)', 'ceil(x)', 'round(x)', 'x^2'].map(e => [e, { expr: e }]))
S('slider', 'math', 'SlidersHorizontal', ['A number you can drag', 'खींचकर बदलने वाली संख्या', 'ಎಳೆದು ಬದಲಿಸುವ ಸಂಖ್ಯೆ'])
S('plot', 'math', 'ChartLine', ['Draws the graph', 'ग्राफ़ बनाता है', 'ಗ್ರಾಫ್ ಬಿಡಿಸುತ್ತದೆ'])
C('stat', 'math', 'ChartColumn', ['Statistic', 'सांख्यिकी', 'ಸಂಖ್ಯಾಶಾಸ್ತ್ರ'], ['Mean, median, spread of data', 'डेटा का माध्य, माध्यिका, फैलाव', 'ಡೇಟಾದ ಸರಾಸರಿ, ಮಧ್ಯಾಂಕ, ಹರಡುವಿಕೆ'], { op: 'mean' },
  [[['Mean', 'माध्य', 'ಸರಾಸರಿ'], { op: 'mean' }], [['Median', 'माध्यिका', 'ಮಧ್ಯಾಂಕ'], { op: 'median' }], [['Mode', 'बहुलक', 'ಬಹುಲಕ'], { op: 'mode' }],
   [['Standard deviation', 'मानक विचलन', 'ಪ್ರಮಾಣಿತ ವಿಚಲನ'], { op: 'stddev' }], [['Variance', 'प्रसरण', 'ಪ್ರಸರಣ'], { op: 'variance' }], ['min', { op: 'min' }], ['max', { op: 'max' }], [['Sum', 'योग', 'ಮೊತ್ತ'], { op: 'sum' }]])

// ---------------- biology ----------------
C('cell', 'biology', 'Circle', ['Cell', 'कोशिका', 'ಕೋಶ'], ['The basic unit of life', 'जीवन की मूल इकाई', 'ಜೀವದ ಮೂಲ ಘಟಕ'], { kind: 'plant' },
  [[['Plant cell', 'पादप कोशिका', 'ಸಸ್ಯ ಕೋಶ'], { kind: 'plant' }], [['Animal cell', 'जंतु कोशिका', 'ಪ್ರಾಣಿ ಕೋಶ'], { kind: 'animal' }], [['Bacterium', 'जीवाणु', 'ಬ್ಯಾಕ್ಟೀರಿಯಾ'], { kind: 'bacteria' }],
   [['Neuron', 'तंत्रिका कोशिका', 'ನರಕೋಶ'], { kind: 'neuron' }], [['Red blood cell', 'लाल रक्त कोशिका', 'ಕೆಂಪು ರಕ್ತ ಕಣ'], { kind: 'rbc' }], [['White blood cell', 'सफ़ेद रक्त कोशिका', 'ಬಿಳಿ ರಕ್ತ ಕಣ'], { kind: 'wbc' }]])
C('biomol', 'biology', 'Dna', ['Biomolecule', 'जैव अणु', 'ಜೈವಿಕ ಅಣು'], ['DNA, RNA, protein, enzyme, ATP', 'DNA, RNA, प्रोटीन, एंज़ाइम, ATP', 'DNA, RNA, ಪ್ರೋಟೀನ್, ಕಿಣ್ವ, ATP'], { kind: 'dna' },
  [['DNA', { kind: 'dna' }], ['RNA', { kind: 'rna' }], [['Protein', 'प्रोटीन', 'ಪ್ರೋಟೀನ್'], { kind: 'protein' }], [['Enzyme', 'एंज़ाइम', 'ಕಿಣ್ವ'], { kind: 'enzyme' }], ['ATP', { kind: 'atp' }], [['Glucose', 'ग्लूकोज़', 'ಗ್ಲೂಕೋಸ್'], { kind: 'glucose' }]])
C('condition', 'biology', 'Sun', ['Condition', 'स्थिति', 'ಸ್ಥಿತಿ'], ['Light, CO2, water or warmth', 'प्रकाश, CO2, पानी या गर्मी', 'ಬೆಳಕು, CO2, ನೀರು ಅಥವಾ ಬೆಚ್ಚನೆ'], { kind: 'light' },
  [[['Sunlight', 'धूप', 'ಸೂರ್ಯನ ಬೆಳಕು'], { kind: 'light' }], ['CO2', { kind: 'co2' }], [['Water', 'पानी', 'ನೀರು'], { kind: 'water' }], [['Warmth 37 C', 'गर्मी 37 C', 'ಬೆಚ್ಚನೆ 37 C'], { kind: 'temp', tempC: 37 }]])

// ---------------- quantum basics ----------------
C('qubit', 'quantum', 'Atom', ['Qubit', 'क्यूबिट', 'ಕ್ಯೂಬಿಟ್'], ['Starts in |0> or |1>', '|0> या |1> से शुरू होता है', '|0> ಅಥವಾ |1> ನಿಂದ ಆರಂಭ'], { kind: 'qubit', state: 0 },
  [['|0>', { state: 0 }], ['|1>', { state: 1 }]])
C('qgate', 'quantum', 'Square', ['Quantum gate', 'क्वांटम गेट', 'ಕ್ವಾಂಟಮ್ ಗೇಟ್'], ['H, X, Y or Z on one qubit', 'एक क्यूबिट पर H, X, Y या Z', 'ಒಂದು ಕ್ಯೂಬಿಟ್ ಮೇಲೆ H, X, Y ಅಥವಾ Z'], { kind: 'gate', gate: 'H' },
  [['H', { gate: 'H' }], ['X', { gate: 'X' }], ['Y', { gate: 'Y' }], ['Z', { gate: 'Z' }]])
C('cnot', 'quantum', 'GitMerge', ['CNOT gate', 'CNOT गेट', 'CNOT ಗೇಟ್'], ['Flips the target when the control is 1', 'कंट्रोल 1 हो तो टारगेट पलटता है', 'ಕಂಟ್ರೋಲ್ 1 ಆದರೆ ಟಾರ್ಗೆಟ್ ತಿರುಗಿಸುತ್ತದೆ'], { kind: 'gate', gate: 'CNOT' })
C('measure', 'quantum', 'Gauge', ['Measurement', 'मापन', 'ಅಳತೆ'], ['Reads 0 or 1 with a probability', 'संभावना के साथ 0 या 1 पढ़ता है', 'ಸಂಭವನೀಯತೆಯೊಂದಿಗೆ 0 ಅಥವಾ 1 ಓದುತ್ತದೆ'], { kind: 'measure' })

// ---------------- AI, finance, law: existing solver parts ----------------
for (const [type, field, icon, desc] of [
  ['dataset', 'ai', 'Database', ['Rows to learn from', 'सीखने के लिए पंक्तियाँ', 'ಕಲಿಯಲು ಸಾಲುಗಳು']], ['split', 'ai', 'Split', ['Holds back rows to test on', 'जाँच के लिए पंक्तियाँ अलग रखता है', 'ಪರೀಕ್ಷೆಗೆ ಸಾಲುಗಳನ್ನು ಬೇರೆ ಇಡುತ್ತದೆ']],
  ['model', 'ai', 'Brain', ['Learns a rule from data', 'डेटा से नियम सीखता है', 'ಡೇಟಾದಿಂದ ನಿಯಮ ಕಲಿಯುತ್ತದೆ']], ['metric', 'ai', 'Target', ['Scores the model', 'मॉडल को अंक देता है', 'ಮಾದರಿಗೆ ಅಂಕ ನೀಡುತ್ತದೆ']],
  ['principal', 'finance', 'Banknote', ['Amount borrowed', 'उधार ली गई रकम', 'ಸಾಲ ಪಡೆದ ಮೊತ್ತ']], ['rate', 'finance', 'Percent', ['Interest per year', 'प्रति वर्ष ब्याज', 'ವರ್ಷಕ್ಕೆ ಬಡ್ಡಿ']],
  ['time', 'finance', 'Clock', ['Length of the loan', 'कर्ज़ की अवधि', 'ಸಾಲದ ಅವಧಿ']], ['emi', 'finance', 'Calculator', ['Monthly instalment', 'मासिक किस्त', 'ಮಾಸಿಕ ಕಂತು']],
  ['compound', 'finance', 'TrendingUp', ['Interest on interest', 'ब्याज पर ब्याज', 'ಬಡ್ಡಿಯ ಮೇಲೆ ಬಡ್ಡಿ']], ['cashflow', 'finance', 'Coins', ['Money in and out by year', 'साल दर साल आने-जाने वाला पैसा', 'ವರ್ಷವಾರು ಬರುವ ಹೋಗುವ ಹಣ']],
  ['npv', 'finance', 'Landmark', ['Value today of future cash', 'भविष्य के पैसे का आज का मूल्य', 'ಭವಿಷ್ಯದ ಹಣದ ಇಂದಿನ ಮೌಲ್ಯ']],
  ['facts', 'law', 'FileText', ['What happened and when', 'क्या हुआ और कब', 'ಏನಾಯಿತು ಮತ್ತು ಯಾವಾಗ']], ['clause', 'law', 'Gavel', ['The kind of claim', 'दावे का प्रकार', 'ದಾವೆಯ ಪ್ರಕಾರ']],
  ['deadline', 'law', 'CalendarClock', ['Time limit to file', 'दायर करने की समय सीमा', 'ದಾಖಲಿಸಲು ಕಾಲಮಿತಿ']], ['notice', 'law', 'Mail', ['Checks a legal notice', 'कानूनी नोटिस जाँचता है', 'ಕಾನೂನು ನೋಟಿಸ್ ಪರಿಶೀಲಿಸುತ್ತದೆ']],
]) S(type, field, icon, desc)

// ---------------- lookups ----------------
const LI = { en: 0, hi: 1, kn: 2 }
export const pick = (v, lang = 'en') => (Array.isArray(v) ? v[LI[lang] ?? 0] || v[0] : v)

export const CATALOG = TYPES
export const CAT_BY_ID = Object.fromEntries(TYPES.map(c => [c.id, c]))
// solver type -> catalogue entry (for presets and descriptions of solver parts)
export const CAT_BY_TYPE = Object.fromEntries(TYPES.filter(c => c.type !== 'item').map(c => [c.type, c]))
export const PRESET_COUNT = TYPES.reduce((a, c) => a + Math.max(1, c.presets.length), 0)
export const CAT_COUNT = TYPES.length

// params for a new node of this component type (concept params carry ref and field for the backend)
export function newParams(entry, presetIdx = entry.type === 'item' && entry.presets.length ? 0 : -1) {
  const pre = presetIdx >= 0 ? entry.presets[presetIdx][1] : {}
  if (entry.type !== 'item') return { ...pre }
  return { ref: entry.id, field: entry.field, group: entry.field === 'quantum' ? 'quantum' : entry.id, ...entry.base, ...pre, ...(presetIdx >= 0 ? { preset: presetIdx } : {}) }
}
export const presetLabel = (entry, k, lang) => (entry?.presets[k] ? pick(entry.presets[k][0], lang) : '')
export const typeName = (entry, t) => (entry.type === 'item' ? pick(entry.name, t.lang) : (t.has('lab.part.' + entry.type) ? t('lab.part.' + entry.type) : entry.type))
export const typeNameEn = entry => (entry.type === 'item' ? pick(entry.name, 'en') : entry.type)
export function searchText(entry, t) {
  const bits = [entry.id, entry.field, typeName(entry, t), pick(entry.desc, t.lang), pick(entry.desc, 'en')]
  if (entry.name) bits.push(...entry.name)
  for (const [l] of entry.presets) bits.push(...(Array.isArray(l) ? l : [l]))
  return bits.join(' ').toLowerCase()
}

// compatibility helpers (one catalogue entry per component type)
export const GROUP_LIST = TYPES.map(c => ({ id: c.id, field: c.field, name: c.name || [c.type], icon: c.icon }))
export const groupLabel = (gr, lang = 'en') => pick(gr.name, lang)
export function catLabel(entry, lang = 'en', k) {
  if (!entry) return ''
  const base = entry.type === 'item' ? pick(entry.name, lang) : entry.type
  return k != null && entry.presets[k] ? `${base} ${pick(entry.presets[k][0], lang)}` : base
}
export const catSearchText = entry => [entry.id, entry.field, ...(entry.name || []), ...entry.presets.flatMap(([l]) => (Array.isArray(l) ? l : [l]))].join(' ').toLowerCase()
