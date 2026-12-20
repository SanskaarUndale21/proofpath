"""Builds the resume test corpus: fictional people in varied layouts, with known ground truth (truth.json).

Run once (needs Microsoft Edge for HTML to PDF and screenshots, python-docx and Pillow):
    .venv/Scripts/python backend/tests/fixtures/resumes/make_fixtures.py
The generated files are committed, so tests never need Edge. Every person, company and link here is made up.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
EDGE = os.environ.get("EDGE", r"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
TMP = HERE / "_build"

BASE_CSS = """
*{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;color:#222;margin:0}
h1{margin:0;font-size:22pt} h2{font-size:12pt;text-transform:uppercase;letter-spacing:.5px;margin:14px 0 6px;border-bottom:1px solid #999}
ul{margin:4px 0 8px 18px;padding:0} li{margin:2px 0} p{margin:4px 0} .r{display:flex;justify-content:space-between} .m{color:#555}
@page{size:A4;margin:14mm}
"""

PEOPLE = {}


def person(key, kind, html=None, truth=None, **kw):
    PEOPLE[key] = {"kind": kind, "html": html, "truth": truth, **kw}


# 1. two columns: main left, sidebar right, header across
person("01_two_column", "text_pdf", html=f"""<html><head><meta charset=utf-8><style>{BASE_CSS}
.grid{{display:grid;grid-template-columns:64% 32%;gap:4%}} .head{{padding-bottom:8px;border-bottom:3px solid #1a5}}</style></head><body>
<div class=head><h1>Priya Nair</h1><div>Data Analyst</div><div class=m>priya.nair.data@example.com | +91 98450 12345 | Kochi, Kerala</div></div>
<div class=grid><div>
<h2>Summary</h2><p>Data analyst who turns raw sales and customer data into clear dashboards and decisions for small retail teams.</p>
<h2>Experience</h2>
<div class=r><b>Data Analyst Intern, Quantix Analytics Pvt Ltd</b><span>Jun 2025 - Dec 2025</span></div>
<ul><li>Wrote SQL queries on a 2 million row orders table to find repeat customers and seasonal demand.</li>
<li>Built weekly Power BI dashboards for 6 store managers; cut manual reporting time by 5 hours a week.</li>
<li>Did data cleaning in Python with Pandas: duplicates, missing values, wrong dates.</li></ul>
<h2>Projects</h2>
<div class=r><b>Retail Sales Dashboard</b><span>2025</span></div>
<ul><li>Power BI dashboard for monthly sales by region and product; github.com/priyanair-data/retail-sales-dashboard</li></ul>
<div class=r><b>Customer Churn Prediction</b><span>2024</span></div>
<ul><li>Logistic regression with scikit-learn to flag customers likely to leave; 81% accuracy on held-out data.</li></ul>
</div><div>
<h2>Skills</h2><p>SQL (Advanced)</p><p>Python</p><p>Pandas</p><p>Excel</p><p>Power BI</p><p>Statistics</p>
<h2>Education</h2><p><b>B.Sc Statistics</b></p><p>St. Teresa's College, Kochi</p><p>2025, CGPA 8.6</p>
<h2>Certifications</h2><p>Google Data Analytics Certificate, Coursera</p><p>Credential ID: GDA7781QX</p>
<h2>Languages</h2><p>English, Malayalam, Hindi</p>
<h2>Links</h2><p>linkedin.com/in/priya-nair-data</p><p>github.com/priyanair-data</p>
</div></div></body></html>""",
       truth={"name": "Priya Nair", "email": "priya.nair.data@example.com", "phone": "9845012345",
              "skills": ["S05", "S01", "S14", "S10", "S13", "S11", "S12", "S15", "S04"], "levels": {"S05": 3},
              "education": ["B.Sc Statistics"], "experience": [{"role": "Data Analyst Intern", "org": "Quantix Analytics Pvt Ltd"}],
              "projects": ["Retail Sales Dashboard", "Customer Churn Prediction"],
              "certifications": [{"name": "Google Data Analytics Certificate", "issuer": "Coursera", "id": "GDA7781QX"}],
              "links": ["github.com/priyanair-data/retail-sales-dashboard", "linkedin.com/in/priya-nair-data", "github.com/priyanair-data"],
              "languages": ["English", "Malayalam", "Hindi"]})

# 2. tables with borders: personal details, education, skills with levels
TB = "table{border-collapse:collapse;width:100%;margin:4px 0} td,th{border:1px solid #444;padding:4px 6px;text-align:left;vertical-align:top}"
person("02_table_based", "text_pdf", html=f"""<html><head><meta charset=utf-8><style>{BASE_CSS}{TB}</style></head><body>
<h1>Rahul Sharma</h1><p>Junior Software Developer</p>
<table><tr><td>Email</td><td>rahul.sharma.dev@example.com</td></tr><tr><td>Phone</td><td>+91 99001 23456</td></tr><tr><td>City</td><td>Indore</td></tr></table>
<h2>Educational Qualifications</h2>
<table><tr><th>Degree</th><th>Institute</th><th>Year</th><th>Score</th></tr>
<tr><td>B.Tech Computer Science</td><td>Shri Vaishnav Institute of Technology</td><td>2025</td><td>7.9 CGPA</td></tr>
<tr><td>12th (CBSE)</td><td>Delhi Public School, Indore</td><td>2021</td><td>88%</td></tr></table>
<h2>Technical Skills</h2>
<table><tr><th>Skill</th><th>Level</th></tr><tr><td>Python</td><td>Advanced</td></tr><tr><td>Java</td><td>Intermediate</td></tr>
<tr><td>MySQL</td><td>Intermediate</td></tr><tr><td>Git</td><td>Basic</td></tr><tr><td>HTML/CSS</td><td>Intermediate</td></tr></table>
<h2>Internship</h2>
<div class=r><b>Software Developer Intern | Codenest Solutions</b><span>Jan 2025 - May 2025</span></div>
<ul><li>Developed REST APIs in Python Flask for an inventory app used by 3 warehouses.</li><li>Fixed 40+ bugs found in testing and wrote unit tests with pytest.</li></ul>
<h2>Projects</h2>
<div class=r><b>Online Bus Pass System</b><span>2024</span></div><ul><li>Java and MySQL web app for student bus passes with QR verification.</li></ul>
<h2>Languages Known</h2><p>Hindi, English</p></body></html>""",
       truth={"name": "Rahul Sharma", "email": "rahul.sharma.dev@example.com", "phone": "9900123456",
              "skills": ["S01", "S28", "S05", "S04", "S03", "S08", "S09", "S07"], "levels": {"S01": 3, "S05": 2, "S04": 1, "S03": 2},
              "education": ["B.Tech Computer Science", "12th"], "experience": [{"role": "Software Developer Intern", "org": "Codenest Solutions"}],
              "projects": ["Online Bus Pass System"], "certifications": [], "links": [], "languages": ["Hindi", "English"]})

# 3. dark sidebar on the left
person("03_sidebar", "text_pdf", html=f"""<html><head><meta charset=utf-8><style>{BASE_CSS}
@page{{margin:0}} .wrap{{display:flex;min-height:297mm}} .side{{width:31%;background:#1f2a44;color:#fff;padding:22px 16px}} .main{{width:69%;padding:22px 24px}}
.side h2{{border-color:#8aa;color:#cde}} .side p{{margin:3px 0}}</style></head><body><div class=wrap>
<div class=side><h2>Contact</h2><p>ananya.rao.ui@example.com</p><p>+91 97400 55667</p><p>Mysuru, Karnataka</p><p>ananyarao.dev</p>
<h2>Skills</h2><p>React</p><p>JavaScript</p><p>TypeScript</p><p>HTML5</p><p>CSS3</p><p>Tailwind CSS</p><p>Figma</p><p>Git</p>
<h2>Languages</h2><p>English</p><p>Kannada</p><p>Telugu</p></div>
<div class=main><h1>Ananya Rao</h1><p style="font-size:13pt;color:#456">Frontend Developer</p>
<h2>Profile</h2><p>Frontend developer focused on fast, accessible interfaces that work on low-end Android phones.</p>
<h2>Work Experience</h2>
<p><b>Frontend Developer Intern</b></p><p>PixelCraft Studio | Jan 2025 - Jun 2025</p>
<ul><li>Built 12 reusable React components with TypeScript for a booking app.</li><li>Improved Lighthouse performance score from 54 to 91 by lazy loading and image compression.</li></ul>
<h2>Projects</h2>
<p><b>Recipe Finder</b></p><p>github.com/ananyarao-ui/recipe-finder</p>
<ul><li>React app that suggests recipes from what is in your kitchen, works offline as a PWA.</li></ul>
<p><b>Kannada Flashcards</b></p><p>ananya-flashcards.netlify.app</p><ul><li>Vanilla JavaScript flashcards with spaced repetition.</li></ul>
<h2>Education</h2><p><b>BCA</b>, JSS College of Arts, Commerce and Science, Mysuru, 2024</p>
</div></div></body></html>""",
       truth={"name": "Ananya Rao", "email": "ananya.rao.ui@example.com", "phone": "9740055667",
              "skills": ["S29", "S02", "S03", "S04"], "levels": {},
              "education": ["BCA"], "experience": [{"role": "Frontend Developer Intern", "org": "PixelCraft Studio"}],
              "projects": ["Recipe Finder", "Kannada Flashcards"], "certifications": [],
              "links": ["ananyarao.dev", "github.com/ananyarao-ui/recipe-finder", "ananya-flashcards.netlify.app"], "languages": ["English", "Kannada", "Telugu"]})

# 4. designed template: banner, emoji icons, cards, dot ratings and progress bars
ICON = '<svg width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#e76f51"/></svg>'
person("04_designed_icons", "text_pdf", html=f"""<html><head><meta charset=utf-8><style>{BASE_CSS}
.ban{{background:linear-gradient(90deg,#264653,#2a9d8f);color:#fff;padding:18px 22px;border-radius:0 0 18px 18px}}
.ban h1{{font-size:26pt;letter-spacing:1px}} .ic{{display:flex;gap:18px;margin-top:6px;font-size:9.5pt}}
.cols{{display:grid;grid-template-columns:36% 60%;gap:4%;padding:10px 18px}} .card{{background:#f4f6f6;border-radius:10px;padding:8px 12px;margin-bottom:10px}}
.bar{{height:6px;background:#ddd;border-radius:3px;margin:2px 0 6px}} .bar i{{display:block;height:6px;background:#e76f51;border-radius:3px}}
h2{{border:none;color:#264653}}</style></head><body>
<div class=ban><h1>VIKRAM SINGH</h1><div>Cloud and DevOps Engineer</div>
<div class=ic><span>&#128231; vikram.singh.cloud@example.com</span><span>&#128222; +91 98290 77123</span><span>&#128205; Jaipur, Rajasthan</span><span>&#128279; github.com/vikram-clouds</span></div></div>
<div class=cols><div>
<div class=card><h2>{ICON} Skills</h2>
<p>AWS &#9679;&#9679;&#9679;&#9679;&#9675;</p><p>Docker &#9679;&#9679;&#9679;&#9679;&#9675;</p><p>Linux &#9679;&#9679;&#9679;&#9675;&#9675;</p>
<p>Kubernetes</p><div class=bar><i style="width:60%"></i></div><p>Python</p><div class=bar><i style="width:40%"></i></div>
<p>Networking (CCNA)</p><div class=bar><i style="width:55%"></i></div><p>Jenkins</p><p>Terraform</p></div>
<div class=card><h2>{ICON} Certifications</h2><p>AWS Certified Cloud Practitioner, Amazon Web Services</p><p>Credential ID: AWSCCP48213</p>
<p>credly.com/badges/9f1c2e7a-vikram-ccp</p></div>
<div class=card><h2>{ICON} Languages</h2><p>Hindi, English, Rajasthani</p></div></div>
<div><div class=card><h2>{ICON} About Me</h2><p>Cloud engineer with 3 years of AWS experience keeping small business apps fast, safe and cheap to run.</p></div>
<div class=card><h2>{ICON} Experience</h2>
<p><b>Cloud Support Associate</b> at Nimbus Cloud Services</p><p class=m>Jul 2022 - Present</p>
<ul><li>Led the migration of 40 customer servers from on-premise to AWS EC2 with zero data loss.</li>
<li>Wrote Docker images and Jenkins pipelines that cut deploy time from 2 hours to 15 minutes.</li>
<li>Handled Linux troubleshooting tickets in Jira for 120+ clients.</li></ul></div>
<div class=card><h2>{ICON} Education</h2><p><b>B.Tech Information Technology</b></p><p>Poornima College of Engineering, Jaipur, 2022</p></div>
</div></div></body></html>""",
       truth={"name": "Vikram Singh", "email": "vikram.singh.cloud@example.com", "phone": "9829077123",
              "skills": ["S22", "S21", "S01", "S20", "S23", "S25"], "levels": {"S22": 4},
              "education": ["B.Tech Information Technology"], "experience": [{"role": "Cloud Support Associate", "org": "Nimbus Cloud Services"}],
              "projects": [], "certifications": [{"name": "AWS Certified Cloud Practitioner", "issuer": "Amazon Web Services", "id": "AWSCCP48213"}],
              "links": ["github.com/vikram-clouds", "credly.com/badges/9f1c2e7a-vikram-ccp"], "languages": ["Hindi", "English"]})

SUNITA = f"""<html><head><meta charset=utf-8><style>{BASE_CSS} body{{padding:30px 40px;font-family:'Times New Roman',serif;font-size:12pt}}</style></head><body>
<h1>Sunita Patil</h1><p>Accounts Assistant | sunita.patil.accts@example.com | +91 94220 33445 | Kolhapur</p>
<h2>Objective</h2><p>Accounts assistant with 2 years in a trading firm, careful with GST filing and daily bookkeeping.</p>
<h2>Experience</h2><p><b>Accounts Assistant, Shree Ganesh Traders</b> (Apr 2023 - Present)</p>
<ul><li>Maintained ledger and journal entries in Tally Prime for 300+ monthly invoices.</li><li>Prepared GST returns (GSTR-1, GSTR-3B) and matched input credit every month.</li>
<li>Made bank reconciliation statements in Excel.</li></ul>
<h2>Education</h2><p>B.Com, Shivaji University, 2023</p>
<h2>Skills</h2><p>Tally Prime, GST, Excel, Bookkeeping</p>
<h2>Languages</h2><p>Marathi, Hindi, English</p></body></html>"""
SUNITA_TRUTH = {"name": "Sunita Patil", "email": "sunita.patil.accts@example.com", "phone": "9422033445",
                "skills": ["S57", "S60", "S10"], "levels": {},
                "education": ["B.Com"], "experience": [{"role": "Accounts Assistant", "org": "Shree Ganesh Traders"}],
                "projects": [], "certifications": [], "links": [], "languages": ["Marathi", "Hindi", "English"]}
# 5. scanned: the page as an image inside a PDF, no text layer
person("05_scanned_image", "scanned_pdf", html=SUNITA, truth=SUNITA_TRUTH, render="scan")

# 6. phone photo of a printed resume (JPG)
IRFAN = f"""<html><head><meta charset=utf-8><style>{BASE_CSS} body{{padding:30px 40px;font-size:12pt}}</style></head><body>
<h1>Mohammed Irfan</h1><p>Electrician | +91 90080 44556 | irfan.electric@example.com | Hubballi</p>
<h2>Skills</h2><ul><li>House wiring and MCB, RCCB fitting</li><li>Electrical safety and lockout tagout</li><li>Motor maintenance, induction motor rewinding</li><li>Multimeter testing</li></ul>
<h2>Experience</h2><p><b>Electrician, Sai Electricals</b> (Jun 2021 - Present)</p><ul><li>Wired 60+ houses and 8 shops; fixed earthing faults.</li></ul>
<h2>Education</h2><p>ITI Electrician, Government ITI Hubballi, 2021</p><h2>Languages</h2><p>Kannada, Urdu, Hindi</p></body></html>"""
person("06_photo_jpg", "photo", html=IRFAN, render="photo",
       truth={"name": "Mohammed Irfan", "email": "irfan.electric@example.com", "phone": "9008044556",
              "skills": ["S42", "S41", "S40", "S38"], "levels": {}, "education": ["ITI Electrician"],
              "experience": [{"role": "Electrician", "org": "Sai Electricals"}], "projects": [], "certifications": [], "links": [],
              "languages": ["Kannada", "Urdu", "Hindi"]})

# 7. DOCX: contact in the page header, list paragraphs, a skills table
person("07_docx", "docx", render="docx",
       truth={"name": "Karthik Reddy", "email": "karthik.reddy.qa@example.com", "phone": "9866012340",
              "skills": ["S09", "S30", "S25", "S05", "S01", "S08"], "levels": {"S09": 3, "S05": 2},
              "education": ["B.E. Electronics"], "experience": [{"role": "QA Engineer Trainee", "org": "TestBridge Technologies"}],
              "projects": ["Selenium Test Suite for E-commerce Checkout"],
              "certifications": [{"name": "ISTQB Foundation Level", "issuer": "", "id": ""}],
              "links": ["github.com/karthik-qa/checkout-tests"], "languages": ["Telugu", "English", "Hindi"]})

# 8. Hindi and English mixed
person("08_hindi_english", "text_pdf", html=f"""<html><head><meta charset=utf-8><style>{BASE_CSS} body{{font-family:'Nirmala UI',Mangal,Arial}}</style></head><body>
<h1>Amit Kumar</h1><p>ग्राहक सेवा प्रतिनिधि / Customer Support Executive</p><p>amit.kumar.support@example.com | +91 93100 66778 | Patna, Bihar</p>
<h2>सारांश / Summary</h2><p>तीन साल का ग्राहक सेवा अनुभव। Customer support with Zendesk and Excel reports.</p>
<h2>अनुभव / Experience</h2>
<p><b>Customer Support Executive, Lokmitra Services Pvt Ltd</b> (Mar 2022 - Present)</p>
<ul><li>रोज़ 60+ कॉल और टिकट Zendesk में हल किए।</li><li>Prepared weekly complaint reports in Excel for the team lead.</li><li>Trained 5 new joiners on customer handling scripts.</li></ul>
<h2>शिक्षा / Education</h2><p>B.A., Patna University, 2021</p>
<h2>कौशल / Skills</h2><p>Customer service, Zendesk, Excel, Written communication, Time management</p>
<h2>भाषाएँ / Languages</h2><p>हिंदी, अंग्रेज़ी, Bhojpuri</p></body></html>""",
       truth={"name": "Amit Kumar", "email": "amit.kumar.support@example.com", "phone": "9310066778",
              "skills": ["S24", "S25", "S10", "S16", "S19"], "levels": {},
              "education": ["B.A."], "experience": [{"role": "Customer Support Executive", "org": "Lokmitra Services Pvt Ltd"}],
              "projects": [], "certifications": [], "links": [], "languages": ["Hindi", "English", "Bhojpuri"]})

# 9. very short fresher
person("09_short_fresher", "text_pdf", html=f"""<html><head><meta charset=utf-8><style>{BASE_CSS}</style></head><body>
<h1>Pooja Shetty</h1><p>pooja.shetty.bsc@example.com | 8105566778 | Udupi</p>
<h2>Education</h2><p>B.Sc Computer Science, MGM College Udupi, 2026 (pursuing)</p>
<h2>Skills</h2><p>Python, HTML, CSS</p>
<h2>Project</h2><p><b>Library Management System</b>: Python and MySQL app to issue and return books.</p>
<h2>Languages</h2><p>English, Kannada, Tulu</p></body></html>""",
       truth={"name": "Pooja Shetty", "email": "pooja.shetty.bsc@example.com", "phone": "8105566778",
              "skills": ["S01", "S03", "S05"], "levels": {},
              "education": ["B.Sc Computer Science"], "experience": [], "projects": ["Library Management System"], "certifications": [],
              "links": [], "languages": ["English", "Kannada", "Tulu"]})

# 10. long, experienced, two pages
LONG_B = "".join(f"<li>{b}</li>" for b in [
    "Led a team of 6 engineers building payment microservices in Java and Spring Boot handling 2 million transactions a day.",
    "Designed PostgreSQL schemas and tuned slow queries; p95 latency dropped from 900 ms to 120 ms.",
    "Moved services to Docker and Kubernetes on AWS with blue-green deploys.",
    "Mentored 4 junior developers through code reviews and weekly design sessions."])
person("10_long_experienced", "text_pdf", html=f"""<html><head><meta charset=utf-8><style>{BASE_CSS}</style></head><body>
<h1>Suresh Iyer</h1><p>Senior Backend Engineer | suresh.iyer.be@example.com | +91 98860 99001 | Bengaluru, Karnataka | linkedin.com/in/suresh-iyer-backend</p>
<h2>Professional Summary</h2><p>Backend engineer with 8 years of experience building reliable Java services for fintech. Comfortable owning a system from design to on-call.</p>
<h2>Work Experience</h2>
<div class=r><b>Senior Software Engineer | Finverse Technologies Pvt Ltd</b><span>Apr 2021 - Present</span></div><ul>{LONG_B}</ul>
<div class=r><b>Software Engineer | Codecraft Solutions</b><span>Jul 2018 - Mar 2021</span></div>
<ul><li>Developed REST APIs for a loan origination system used by 3 banks.</li><li>Wrote JUnit tests to raise coverage from 35% to 80%.</li>
<li>Automated releases with Jenkins and shell scripting on Linux servers.</li><li>Worked with business analysts on requirement gathering for new loan products.</li></ul>
<div class=r><b>Systems Engineer Trainee | Infosys Limited</b><span>Aug 2016 - Jun 2018</span></div>
<ul><li>Maintained Oracle PL/SQL batch jobs for a retail bank.</li><li>Fixed production defects and wrote root cause notes.</li></ul>
<h2>Projects</h2>
<div class=r><b>Ledger Reconciliation Engine</b><span>2023</span></div><ul><li>Kafka based matching of bank statements with internal ledgers; 99.7% auto match. Tech: Java, Kafka, PostgreSQL</li></ul>
<div class=r><b>Open-source Rate Limiter</b><span>2020</span></div><ul><li>github.com/sureshiyer/ratelimiter-java, a token bucket rate limiter library with 300+ stars.</li></ul>
<h2>Certifications</h2><ul><li>Oracle Certified Professional, Java SE 11 Developer, Oracle (2019)</li><li>AWS Certified Solutions Architect Associate, Amazon Web Services, ID: AWS-SAA-55102 (2022)</li></ul>
<h2>Technical Skills</h2><p>Languages: Java (8 years), Python, SQL</p><p>Frameworks: Spring Boot, Microservices, JUnit</p><p>Data: PostgreSQL, Kafka, Redis</p>
<p>Cloud and tools: AWS, Docker, Kubernetes, Jenkins, Git, Linux</p>
<h2>Education</h2><p>B.E. Computer Science and Engineering, PES Institute of Technology, Bengaluru, 2016</p>
<h2>Languages</h2><p>English, Tamil, Kannada, Hindi</p>
<div style="page-break-before:always"></div><h2>Achievements</h2><ul><li>Spot award for zero-downtime database migration, 2022.</li><li>Speaker at a Bengaluru Java meetup on idempotent payment APIs.</li></ul>
</body></html>""",
       truth={"name": "Suresh Iyer", "email": "suresh.iyer.be@example.com", "phone": "9886099001",
              "skills": ["S28", "S05", "S22", "S08", "S09", "S21", "S01", "S04", "S26", "S07"], "levels": {"S28": 4},
              "education": ["B.E. Computer Science and Engineering"],
              "experience": [{"role": "Senior Software Engineer", "org": "Finverse Technologies Pvt Ltd"}, {"role": "Software Engineer", "org": "Codecraft Solutions"},
                             {"role": "Systems Engineer Trainee", "org": "Infosys Limited"}],
              "projects": ["Ledger Reconciliation Engine", "Open-source Rate Limiter"],
              "certifications": [{"name": "Oracle Certified Professional, Java SE 11 Developer", "issuer": "Oracle", "id": ""},
                                 {"name": "AWS Certified Solutions Architect Associate", "issuer": "Amazon Web Services", "id": "AWS-SAA-55102"}],
              "links": ["linkedin.com/in/suresh-iyer-backend", "github.com/sureshiyer/ratelimiter-java"], "languages": ["English", "Tamil", "Kannada", "Hindi"]})

# 11. keyword-stuffed fake
STUFF = ("Python, Java, JavaScript, TypeScript, React, Angular, Vue, Node.js, Django, Flask, SQL, MySQL, MongoDB, AWS, Azure, Docker, Kubernetes, "
         "Linux, Git, Machine Learning, Deep Learning, NLP, Power BI, Tableau, Excel, Pandas, Selenium, Jira, Networking, Statistics, "
         "Problem solving, Teamwork, Communication skills, Time management")
person("11_keyword_stuffed", "text_pdf", html=f"""<html><head><meta charset=utf-8><style>{BASE_CSS}</style></head><body>
<h1>Arjun Mehta</h1><p>arjun.mehta.tech@example.com | +91 90040 11223 | Mumbai</p>
<h2>Career Objective</h2><p>Seeking a challenging role in a reputed organisation where I can use my skills.</p>
<h2>Skills</h2><p>{STUFF}</p>
<h2>Projects</h2><p><b>Website</b></p><p>Made a website.</p>
<h2>Education</h2><p>B.Sc IT, Mumbai University, 2025</p></body></html>""",
       truth={"name": "Arjun Mehta", "email": "arjun.mehta.tech@example.com", "phone": "9004011223",
              "skills": ["S01", "S28", "S02", "S29", "S05", "S22", "S21", "S04", "S15", "S54", "S13", "S10", "S14", "S09", "S25", "S20", "S11",
                         "S32", "S18", "S17", "S19"], "levels": {},
              "education": ["B.Sc IT"], "experience": [], "projects": ["Website"], "certifications": [], "links": [], "languages": [],
              "flags": ["many_listed_unused"]})

# 12. plain text, nurse
NURSE = """FATIMA SHAIKH
Staff Nurse
fatima.shaikh.rn@example.com, +91 99200 77881, Aurangabad, Maharashtra

PROFILE
Registered nurse with 4 years in a 200-bed hospital ward. Calm in emergencies and careful with medicines.

EXPERIENCE
Staff Nurse - City Care Hospital (Jan 2021 - Present)
- Monitored vital signs and lab values for 12 patients per shift and escalated abnormal results.
- Calculated IV rate and drug doses (mg/kg) for paediatric patients, double checked with a second nurse.
- Followed infection control and hand hygiene audits; ward infection rate fell 30%.
- Updated health records and ICD-10 codes in the hospital system.

EDUCATION
B.Sc Nursing, Government College of Nursing, Aurangabad, 2020

CERTIFICATIONS
Basic Life Support (BLS), American Heart Association, Certificate No: BLS-2023-88812

SKILLS
Patient care, Medical terminology, Vital signs, Dosage calculation, Infection control, Medical coding

LANGUAGES
Urdu, Marathi, Hindi, English
"""
person("12_plain_text", "text", text=NURSE,
       truth={"name": "Fatima Shaikh", "email": "fatima.shaikh.rn@example.com", "phone": "9920077881",
              "skills": ["S72", "S73", "S74", "S75", "S76"], "levels": {"S73": 3, "S75": 4},
              "education": ["B.Sc Nursing"], "experience": [{"role": "Staff Nurse", "org": "City Care Hospital"}], "projects": [],
              "certifications": [{"name": "Basic Life Support (BLS)", "issuer": "American Heart Association", "id": "BLS-2023-88812"}],
              "links": [], "languages": ["Urdu", "Marathi", "Hindi", "English"]})

# 13. Kannada and English headings, electronics, three skill columns
person("13_kannada_english", "text_pdf", html=f"""<html><head><meta charset=utf-8><style>{BASE_CSS} body{{font-family:'Nirmala UI',Tunga,Arial}}
.three{{display:grid;grid-template-columns:1fr 1fr 1fr}}</style></head><body>
<h1>Deepa Gowda</h1><p>Embedded Systems Engineer | deepa.gowda.ece@example.com | +91 96110 22334 | Mandya</p>
<h2>ಕೌಶಲ್ಯಗಳು / Skills</h2><div class=three><p>Arduino</p><p>Embedded C</p><p>PCB design (KiCad)</p><p>Multimeter, Oscilloscope</p><p>Digital electronics</p><p>Circuit analysis</p></div>
<h2>ಅನುಭವ / Experience</h2><p><b>Embedded Intern, Volta Motors</b> (Jan 2025 - Jun 2025)</p>
<ul><li>Wrote embedded C firmware for an STM32 battery monitor.</li><li>Designed a 2-layer PCB in KiCad and tested boards with an oscilloscope.</li></ul>
<h2>ಯೋಜನೆಗಳು / Projects</h2><p><b>Smart Irrigation Controller</b></p><ul><li>Arduino based soil moisture controller for a 1 acre farm. github.com/deepa-gowda/smart-irrigation</li></ul>
<h2>ಶಿಕ್ಷಣ / Education</h2><p>B.E. Electronics and Communication, PES College of Engineering, Mandya, 2025</p>
<h2>ಭಾಷೆಗಳು / Languages</h2><p>ಕನ್ನಡ, English, Hindi</p></body></html>""",
       truth={"name": "Deepa Gowda", "email": "deepa.gowda.ece@example.com", "phone": "9611022334",
              "skills": ["S35", "S37", "S38", "S34", "S33"], "levels": {"S35": 3},
              "education": ["B.E. Electronics and Communication"], "experience": [{"role": "Embedded Intern", "org": "Volta Motors"}],
              "projects": ["Smart Irrigation Controller"], "certifications": [], "links": ["github.com/deepa-gowda/smart-irrigation"],
              "languages": ["Kannada", "English", "Hindi"]})

# the five PDFs in dist/resumes (real layouts used in demos)
DIST = {
    "01_GOOD_Aarav_Deshpande_VLSI.pdf": {"name": "Aarav Deshpande", "email": "aarav.deshpande@example.com", "phone": "9000011111",
                                         "skills": ["S34", "S01", "S06", "S04", "S54"], "education": ["B.E. Electronics and Communication"], "experience": [],
                                         "projects": ["Kestrel-1: SIMT GPU core, RTL to GDS", "10-bit SAR ADC with capacitive DAC", "NovaTorch: CUDA deep learning framework"],
                                         "certifications": [], "links": ["github.com/SanskaarUndale21", "github.com/SanskaarUndale21/kestrel-1-gpu",
                                                                         "github.com/SanskaarUndale21/sar10-cdac-sky130", "github.com/SanskaarUndale21/novatorch"],
                                         "languages": ["English", "Kannada", "Hindi", "Marathi"]},
    "02_GOOD_Meera_Kulkarni_FullStack.pdf": {"name": "Meera Kulkarni", "email": "meera.kulkarni@example.com", "phone": "9000022222",
                                             "skills": ["S02", "S29", "S03", "S01", "S08", "S22", "S04"], "education": ["B.E. Computer Science"], "experience": [],
                                             "projects": ["Vaakya.ai: speech-therapy practice for aphasia", "Product intelligence enrichment pipeline", "Ghost Fleet: NASA Space Apps 2026"],
                                             "certifications": [], "links": ["github.com/SanskaarUndale21", "github.com/SanskaarUndale21/vaakya-ai", "vaakya-ai-lovat.vercel.app",
                                                                             "github.com/SanskaarUndale21/unilog-product-intelligence", "unilog-product-intelligence.vercel.app",
                                                                             "github.com/SanskaarUndale21/ghost-fleet-nasa", "ghost-fleet-omega.vercel.app"],
                                             "languages": ["English", "Kannada", "Hindi"]},
    "03_GOOD_Kiran_Patil_AI_ML.pdf": {"name": "Kiran Patil", "email": "kiran.patil@example.com", "phone": "9000033333",
                                      "skills": ["S01", "S54", "S12", "S22", "S04"], "education": ["B.E. Electronics and Communication"], "experience": [],
                                      "projects": ["Disha AI: road damage detection and safe routing", "Arecanut plantation monitoring with a virtual drone",
                                                   "FSOC coarse-alignment tracker (Smart India Hackathon 2026)"], "certifications": [],
                                      "links": ["github.com/SanskaarUndale21", "github.com/SanskaarUndale21/Disha-AI", "github.com/SanskaarUndale21/arecanut-drone-simulation",
                                                "github.com/SanskaarUndale21/SIH26169"], "languages": ["English", "Kannada", "Hindi"]},
    "04_BAD_Rohit_Verma_keyword_stuffed.pdf": {"name": "Rohit Verma", "email": "rohit.verma@example.com", "phone": "9000044444",
                                               "skills": ["S01", "S28", "S06", "S02", "S29", "S22", "S54", "S55", "S15", "S05", "S10", "S13", "S31", "S18"],
                                               "education": ["B.Tech Computer Science"], "experience": [],
                                               "projects": ["Built the freeCodeCamp learning platform", "Created a multi-agent AI framework", "AI video clipping SaaS", "Blockchain voting system"],
                                               "certifications": [{"name": "AWS Certified Solutions Architect Professional", "issuer": "AWS", "id": ""},
                                                                  {"name": "Google Professional Machine Learning Engineer", "issuer": "Google", "id": ""},
                                                                  {"name": "Microsoft Azure AI Engineer", "issuer": "Microsoft", "id": ""},
                                                                  {"name": "Certified Kubernetes Administrator", "issuer": "", "id": ""}],
                                               "links": ["github.com/SanskaarUndale21", "github.com/SanskaarUndale21/freeCodeCamp", "github.com/SanskaarUndale21/openai-agents-js",
                                                         "github.com/SanskaarUndale21/ClipOS", "github.com/SanskaarUndale21/blockchain-voting-pro"], "languages": [],
                                               "flags": ["many_listed_unused"]},
    "05_BAD_Neha_Joshi_borrowed_projects.pdf": None,   # truth written below after reading the file once
}


def edge(args):
    subprocess.run([EDGE, "--headless=new", "--disable-gpu", "--no-first-run", "--mute-audio", f"--user-data-dir={TMP / 'edge'}", *args],
                   check=True, timeout=90, capture_output=True)


def main():
    TMP.mkdir(exist_ok=True)
    truth = {}
    for key, p in PEOPLE.items():
        t = dict(p["truth"])
        if p["kind"] == "text":
            out = HERE / f"{key}.txt"
            out.write_text(p["text"], encoding="utf-8")
        elif p.get("render") == "docx":
            out = HERE / f"{key}.docx"
            make_docx(out)
        else:
            src = TMP / f"{key}.html"
            src.write_text(p["html"], encoding="utf-8")
            if p.get("render") in ("scan", "photo"):
                png = TMP / f"{key}.png"
                edge([f"--screenshot={png}", "--window-size=900,1200", "--hide-scrollbars", src.as_uri()])
                from PIL import Image, ImageFilter
                im = Image.open(png).convert("L" if p["render"] == "scan" else "RGB")
                if p["render"] == "scan":
                    im = im.rotate(.6, expand=True, fillcolor=255).filter(ImageFilter.GaussianBlur(.6))
                    out = HERE / f"{key}.pdf"
                    im.save(out, "PDF", resolution=110)
                else:
                    im = im.rotate(-1.2, expand=True, fillcolor=(235, 230, 220)).filter(ImageFilter.GaussianBlur(.5))
                    out = HERE / f"{key}.jpg"
                    im.save(out, "JPEG", quality=72)
            else:
                out = HERE / f"{key}.pdf"
                edge(["--no-pdf-header-footer", f"--print-to-pdf={out}", src.as_uri()])
        t["kind"] = p["kind"]
        truth[out.name] = t
    for f, t in DIST.items():
        if t is None:
            t = {"name": "Neha Joshi", "email": "neha.joshi@example.com", "phone": "9000055555", "skills": ["S28", "S29", "S54", "S22", "S34", "S01", "S15"],
                 "education": ["B.E. Information Science"], "experience": [],
                 "projects": ["React: core maintainer", "TensorFlow: built the training engine", "Personal portfolio", "Kestrel-1 GPU chip"],
                 "certifications": [{"name": "Deep Learning Specialization", "issuer": "", "id": ""}, {"name": "Oracle Java Certified Expert", "issuer": "Oracle", "id": ""}],
                 "links": ["github.com/neha-joshi-dev-2026", "github.com/facebook/react", "github.com/tensorflow/tensorflow", "neha-joshi-portfolio-2026.vercel.app",
                           "github.com/SanskaarUndale21/kestrel-1-gpu", "coursera.org/account/accomplishments/verify/FAKE2026NJ"], "languages": []}
        truth["dist/resumes/" + f] = {**t, "kind": "text_pdf", "levels": t.get("levels", {})}
    (HERE / "truth.json").write_text(json.dumps(truth, indent=1, ensure_ascii=False), encoding="utf-8")
    print("wrote", len(truth), "cases")


def make_docx(out):
    import docx
    from docx.shared import Pt
    d = docx.Document()
    d.styles["Normal"].font.name = "Calibri"
    d.styles["Normal"].font.size = Pt(11)
    hp = d.sections[0].header.paragraphs[0]
    hp.text = "karthik.reddy.qa@example.com | +91 98660 12340 | Hyderabad | github.com/karthik-qa"
    d.add_heading("Karthik Reddy", 0)
    d.add_paragraph("QA Engineer")
    d.add_heading("Summary", 1)
    d.add_paragraph("Software tester who finds bugs before customers do. Manual and automation testing for web apps.")
    d.add_heading("Experience", 1)
    d.add_paragraph("QA Engineer Trainee, TestBridge Technologies    Aug 2024 - Present").runs[0].bold = True
    for b in ["Wrote 350 test cases for a hospital billing web app and tracked defects in Jira.",
              "Automated 120 regression tests with Selenium and Python, run nightly.",
              "Tested REST APIs in Postman and checked database results with SQL queries."]:
        d.add_paragraph(b, style="List Bullet")
    d.add_heading("Projects", 1)
    d.add_paragraph("Selenium Test Suite for E-commerce Checkout").runs[0].bold = True
    d.add_paragraph("Page object model tests for cart and payment flows. github.com/karthik-qa/checkout-tests", style="List Bullet")
    d.add_heading("Skills", 1)
    tb = d.add_table(rows=4, cols=2)
    tb.style = "Table Grid"
    for i, (a, b) in enumerate([("Manual testing", "Advanced"), ("Selenium", "Intermediate"), ("SQL", "Intermediate"), ("Test case design", "Advanced")]):
        tb.cell(i, 0).text, tb.cell(i, 1).text = a, b
    d.add_heading("Certifications", 1)
    d.add_paragraph("ISTQB Foundation Level (2024)", style="List Bullet")
    d.add_heading("Education", 1)
    d.add_paragraph("B.E. Electronics, Vasavi College of Engineering, Hyderabad, 2024")
    d.add_heading("Languages", 1)
    d.add_paragraph("Telugu, English, Hindi")
    d.save(out)


if __name__ == "__main__":
    sys.exit(main())
