#!/usr/bin/env python3
"""Build the fillable Purchase Order template (app/assets/po_template.docx)
from the River View CHS PO draft. Every variable is a {{PLACEHOLDER}} kept in a
single run so the browser can fill it with a plain string replace.

Fixes vs the draft: section numbers run 1-14 without repeats, appendix list
matches the appendices actually attached (A1 Scope, A2 Timelines, A3 Technical
assumptions & owner support, A4 AMC), "Rs. 7,09,200Lac" typo removed.
"""
import re
from pathlib import Path
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, Cm, RGBColor

OUT = Path(__file__).resolve().parent / "raw_templates" / "po_template.docx"
NAVY = "1F4E79"
GREY = "F2F2F2"

doc = Document()
sec = doc.sections[0]
sec.page_height, sec.page_width = Cm(29.7), Cm(21.0)
sec.left_margin = sec.right_margin = Cm(2.0)
sec.top_margin = sec.bottom_margin = Cm(2.0)

st = doc.styles["Normal"]
st.font.name = "Times New Roman"
st.font.size = Pt(11)
st.element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
st.paragraph_format.space_after = Pt(4)
st.paragraph_format.line_spacing = 1.15

# footer page numbers
fp = sec.footer.paragraphs[0]
fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = fp.add_run("Purchase Order · {{CUSTOMER_NAME}} · {{CAPACITY_LABEL}}   |   Page ")
r.font.size = Pt(8)
for kind, txt in (("begin", None), (None, "PAGE"), ("end", None)):
    run = fp.add_run()
    run.font.size = Pt(8)
    if kind:
        el = OxmlElement("w:fldChar"); el.set(qn("w:fldCharType"), kind); run._r.append(el)
    else:
        el = OxmlElement("w:instrText"); el.set(qn("xml:space"), "preserve"); el.text = txt; run._r.append(el)

TOKEN = re.compile(r"(\*\*.+?\*\*|__.+?__|\{\{[A-Z0-9_]+\}\})")


def add_runs(p, text, bold=False, italic=False, size=None, color=None, underline=False):
    """Mini-markup: **bold**, __underline__; placeholders always get their own run."""
    for part in TOKEN.split(text):
        if not part:
            continue
        b, u = bold, underline
        if part.startswith("**__") and part.endswith("__**"):
            part, b, u = part[4:-4], True, True
        elif part.startswith("**") and part.endswith("**"):
            part, b = part[2:-2], True
        elif part.startswith("__") and part.endswith("__"):
            part, u = part[2:-2], True
        # split again so a placeholder inside bold still stands alone
        for sub in re.split(r"(\{\{[A-Z0-9_]+\}\})", part):
            if not sub:
                continue
            run = p.add_run(sub)
            run.bold, run.italic, run.underline = b, italic, u
            if size:
                run.font.size = Pt(size)
            if color:
                run.font.color.rgb = RGBColor.from_string(color)
    return p


def para(text="", indent=0.0, hanging=0.0, align="justify", bold=False, italic=False, size=None,
         space_after=4, color=None, underline=False, keep=False):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.left_indent = Cm(indent + hanging)
    if hanging:
        pf.first_line_indent = Cm(-hanging)
    pf.space_after = Pt(space_after)
    if keep:
        pf.keep_with_next = True
    p.alignment = {"justify": WD_ALIGN_PARAGRAPH.JUSTIFY, "center": WD_ALIGN_PARAGRAPH.CENTER,
                   "left": WD_ALIGN_PARAGRAPH.LEFT, "right": WD_ALIGN_PARAGRAPH.RIGHT}[align]
    add_runs(p, text, bold=bold, italic=italic, size=size, color=color, underline=underline)
    return p


def heading(text, level=1):
    p = para("", align="left", space_after=6, keep=True)
    p.paragraph_format.space_before = Pt(10 if level == 1 else 6)
    add_runs(p, text, bold=True, underline=(level == 1), size=12 if level == 1 else 11)
    return p


def item(label, text, level=1):
    """'a.' style list item with hanging indent."""
    base = {1: 0.6, 2: 1.4, 3: 2.2}[level]
    return para(f"{label}\t{text}" if label else text, indent=base, hanging=0.8)


def bullet(text, level=1):
    return item("•", text, level)


def page_break():
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def shade(cell, hex_fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear"); shd.set(qn("w:color"), "auto"); shd.set(qn("w:fill"), hex_fill)
    tcPr.append(shd)


def cell_text(cell, text, bold=False, align="left", color=None, size=10, italic=False):
    cell.text = ""
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(1)
    p.alignment = {"left": WD_ALIGN_PARAGRAPH.LEFT, "center": WD_ALIGN_PARAGRAPH.CENTER,
                   "right": WD_ALIGN_PARAGRAPH.RIGHT}[align]
    lines = text.split("\n")
    for i, line in enumerate(lines):
        if i:
            p = cell.add_paragraph()
            p.paragraph_format.space_after = Pt(1)
            p.alignment = cell.paragraphs[0].alignment
        add_runs(p, line, bold=bold, size=size, color=color, italic=italic)


def table(rows, widths, header_fill=GREY, header_color=None, aligns=None, bold_first_col=False, size=10,
          total_row=False):
    t = doc.add_table(rows=len(rows), cols=len(widths))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    tblPr = t._tbl.tblPr
    # t.autofit = False above already writes <w:tblLayout w:type="fixed"/> in schema order; a second one breaks validation
    for ci, wv in enumerate(widths):
        t.columns[ci].width = Cm(wv)
    for ri, row in enumerate(rows):
        for ci, val in enumerate(row):
            c = t.cell(ri, ci)
            c.width = Cm(widths[ci])
            al = (aligns[ci] if aligns else "left") if ri else "center"
            is_head = ri == 0
            is_total = total_row and ri == len(rows) - 1
            cell_text(c, val, bold=is_head or is_total or (bold_first_col and ci == 1),
                      align=al, color=(header_color if is_head else None), size=size)
            if is_head:
                shade(c, header_fill)
            elif is_total:
                shade(c, "DDEBF7")
    if len(rows) <= 8:  # keep short tables on one page
        for row in t.rows[:-1]:
            for c in row.cells:
                for pp in c.paragraphs:
                    pp.paragraph_format.keep_with_next = True
    for row in t.rows:  # never split a row across pages
        trPr = row._tr.get_or_add_trPr()
        cs = OxmlElement("w:cantSplit"); trPr.append(cs)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)
    return t


# ───────────────────────── Cover letter ─────────────────────────
para("<ON THE LETTER HEAD OF CUSTOMER>", align="center", bold=True, italic=True, space_after=10)
para("__PURCHASE ORDER__", align="center", bold=True, size=13, space_after=12)
para("Date: {{PO_DATE}}", align="right", space_after=10)
para("**From,**", align="left")
for line in ["{{CUSTOMER_NAME}}", "{{CUSTOMER_ADDRESS}}", "Email ID : {{CUSTOMER_EMAIL}}", "GSTIN : {{CUSTOMER_GSTIN}}"]:
    para(line, indent=0.4, align="left")
para("**To,**", align="left")
for line in ["**Solar Square Energy Pvt Ltd**", "Suvidha Square, 1101-B, 11th Floor, Junction of S.V.Road, &,",
             "Caeser Road, Besides Amboli, Mumbai, Maharashtra 400058.", "CIN U40104MH2015PTC264250.",
             "GSTIN: 27AAVCS8269F1ZI."]:
    para(line, indent=0.4, align="left")
para("We are pleased to release the Purchase Order for **{{CAPACITY_LABEL}}** Solar PV Power Plant for "
     "**{{CUSTOMER_NAME}}**. This offer captures techno-commercial conditions for the supply of material & services "
     "as per mutual agreement, based on the availability of modules. Please note the following:", indent=0.4)
bullet("SolarSquare will undertake the turnkey Engineering Procurement Construction for the Solar PV power plant as per the Purchase Order.")
bullet("Insurance during construction, transportation, erection, and commissioning shall be in the scope of SolarSquare.")
bullet("This offer expires on {{OFFER_EXPIRY}}. All orders placed after this date may be subject to revised pricing or availability.")
doc.add_paragraph()
sig = doc.add_table(rows=3, cols=2)
for ci, (a, b, c) in enumerate([("**For, SolarSquare Energy Pvt Ltd**", "{{SSE_SIGNATORY}}", "**{{SSE_DESIGNATION}}**"),
                                 ("**For, {{CUSTOMER_NAME}}**", "{{CUST_SIGNATORY}}", "**{{CUST_DESIGNATION}}**")]):
    cell_text(sig.cell(0, ci), a, size=11)
    cell_text(sig.cell(1, ci), "\n\n\n", size=11)
    cell_text(sig.cell(2, ci), f"{b}\n{c}", size=11)
page_break()

# ───────────────────────── Executive summary ─────────────────────────
para("**EXECUTIVE SUMMARY OF OFFER**", align="left", size=12, space_after=8)
heading("1. PROJECT SUMMARY")
item("a.", "Capacity – **{{CAPACITY_LABEL}}**")
item("b.", "{{TIMELINE_DAYS}} days timeline for the project will begin from the later of")
for r_, t_ in zip(["i.", "ii.", "iii.", "iv."], ["Date of approval of design", "Signed PO", "Advance amount",
                                                  "Date of sanction letter (In loan cases)"]):
    item(r_, t_, 2)
item("c.", "Offer price of project is as below:")
for r_, t_ in zip(["i.", "ii.", "iii.", "iv.", "v."],
                  ["Offer Price (pre GST) – {{RATE_LABEL}}", "Total Cost of the project – {{TOTAL_PRE}}",
                   "Total Cost of Project (incl GST) – {{TOTAL_INCL}}", "Subsidy amount – {{SUBSIDY}}",
                   "Net total Cost of the project – {{NET_COST}}"]):
    item(r_, t_, 2)

heading("2. DEFINITIONS")
defs = [
    ("Installation", "shall mean the process of completing the setup of the system, including the structure, modules, earthing, lightning arrestor (if any), inverter, AC-DC cabling, and ACDB, in accordance with the approved design and technical specifications. Installation shall not include the resolution of punch points or test charging of the system."),
    ("Design Completion", "shall mean the stage at which the 3D system design is finalized and formally approved by the Client."),
    ("Commissioning", "shall mean the installation, testing, charging, and activation of the Net Meter, Generation Meter, and Inverter in accordance with the agreed technical specifications."),
    ("Subsidy Token", "shall mean the process of obtaining the AC-side subsidy token from the concerned authority as required under the applicable subsidy scheme, for the commissioned system."),
    ("Handover", "shall mean the stage at which the system, upon completion of installation and successful commissioning, is formally transferred to the Customer, with all punch points / aesthetic points duly closed."),
]
for lab, (k, v) in zip("abcde", defs):
    item(f"{lab}.", f"**“{k}”** {v}")

heading("3. PAYMENT TERMS")
item("a.", "All payments will be made by RTGS or NEFT or cheque’s within 3 days from the date of issue of Invoice. In the event of a delay in payment, the Customer agrees to pay a late fee of 1.5% per month on the overdue balance. The late fee will accrue from the due date until full payment is received and the time limit for project execution will be extended without any penalty. In case of cheque dishonour, a charge of ₹5,000 per dishonoured cheque shall be payable by the Customer, in addition to the outstanding amount and applicable late fees.")
item("b.", "**Payment Milestone:**")
rows = [["#", "Milestone", "%", "Amount (Pre GST) (₹)", "GST @ {{GST_PCT}} (₹)", "Amount (Incl GST) (₹)"]]
for i in range(1, 7):
    rows.append([f"{i}.", f"{{{{M{i}_NAME}}}}", f"{{{{M{i}_PCT}}}}", f"{{{{M{i}_PRE}}}}", f"{{{{M{i}_GST}}}}", f"{{{{M{i}_INCL}}}}"])
rows.append(["", "Total", "100%", "{{MT_PRE}}", "{{MT_GST}}", "{{MT_INCL}}"])
table(rows, [1.0, 6.0, 1.6, 2.9, 2.4, 2.9], header_fill=NAVY, header_color="FFFFFF",
      aligns=["center", "left", "center", "right", "right", "right"], total_row=True)
item("c.", "Applicable GST rates: Solar @ {{GST_PCT}} and O&M/ AMC Service @ 18%. 100% GST of the Material or Service Value shall be paid along with the milestone payments.")
item("d.", "Transfer of warranty and AMC shall commence only upon the full and final settlement of the payment corresponding to the final milestone under this Purchase Order/Agreement.")

heading("4. PRICE FLUCTUATIONS")
item("a.", "Material will be delivered with the Incoterm FOR site, inclusive of transportation costs.")
item("b.", "The parties agree that the prices set forth in this Agreement may be subject to adjustment during the term of this Agreement in the event of changes in external costs, including but not limited to:")
for t_ in ["Changes in Government regulations, taxes, or tariffs,", "Changes in Duties, Import Duties, Anti-dumping duties, Safeguard dues",
           "Change in tariff/electricity order, net metering norms, policy changes by the government",
           "Change in government policies, regulations, rules, implementations, interpretations of existing rules",
           "USD exchange is assumed at {{USD_RATE}}, any change beyond +/- ₹ 1 will increase/decrease the pro rata cost. The prices will be locked at the stage when advance payment milestone is completed."]:
    bullet(t_, 2)
item("c.", "If post detailed design completion, installable AC or DC capacity increases, the Customer needs to pay a pro-rata increase in capacity (inverter or panels). Accordingly, customers will also get higher subsidies.")
item("d.", "Specific exclusions from price in Customer Scope:")
bullet("Water, Internet Connection, Power, Service Lift, Storage Space, Roof Access, Lift access, RO Softener, Spare Feeder, Ladder, Load Enhancement, and any infra changes like dismantling, Material Movement, Solar heater removal, Meter Merging etc.", 2)

heading("5. DISCOM RELATED")
para("**a. Meter Merging (If applicable):**", indent=0.4, align="left")
for t_ in ["Meter merging shall be in customer’s scope.",
           "For load enhancement and meter merging, Customer is required to make the applicable payments such as Demand Draft (Security Deposit) and also carry any on-site work related to cable changes, meter replacement, MCB, DB, and associated materials/workmanship. SSE will assist with the documentation and DISCOM processes.",
           "If the customer has an active duct, same is to be used for meter merging. If the duct is full, additional laying of duct will be in customer scope.",
           "If there is insufficient load capacity available on the respective transformer, the load enhancement process may take additional time.",
           "In the event that SSE needs to lay cables from the existing trench for meter merging purposes, the following needs to be made available:"]:
    item("-", t_)
item("a.", "Trench Clearance: The trench required for meter merging needs to be clear and accessible; if the same is not available, the trench clearance shall be in the scope of customer.", 2)
item("b.", "Alternative Route: If the meter merging involves an alternative route which was not known at the initial stage, customer shall provide SSE the additional cost for the civil work required to complete the meter merging, along with the cost of materials, including but not limited to Paver blocks, Tiles, PVC/DWC/Hume pipes, Cement, Sand, Aggregate, Cable chamber, labour charges and other service cost if applicable. Also any increase in cable length not originally part of design due to alternative route considered.", 2)
item("-", "If the above-mentioned situation is discovered at the time of installation, it is necessary to extend the previously agreed timeline to complete the above activities.")
para("**b. Bill Correction / Change of Name (If applicable)**", indent=0.4, align="left")
item("-", "SSE will assist with the DISCOM process. However, if the consumer applies independently, SSE will not be responsible for completing the process.")
item("-", "The Society shall be solely responsible for coordinating with and raising any billing-related queries, disputes, corrections, or issues directly with the relevant DISCOM/{{DISCOM}}. The Vendor shall not be responsible for resolving electricity billing matters, except for providing reasonable technical assistance or documentation, if required.")
para("**c. Solar Bill Generation**", indent=0.4, align="left")
item("-", "Expected Generation for the plant shall be {{EXPECTED_GEN}} kWh/kWp, subject to GHI of {{GHI}} kWh/m², Performance Ratio PR: {{PR}}. The overall plant performance degradation is considered at 1% per annum. However, the module performance degradation shall be considered at 0.55% per annum.")
item("-", "The expected generation is subject to minor changes upon revision in final post sales design and approval from customer.")
item("-", "Typically, the first solar bill is generated within two billing cycles after the commissioning of the solar power plant. In the meantime, DISCOM may generate average bills, which the consumer is responsible for paying. (The average bill paid by the consumer will be adjusted in the first solar bill.)")
item("-", "In case the existing site transformer or electrical infrastructure is deemed inadequate or overloaded for the proposed solar setup, all responsibility for implementing the necessary load upgrade or DISCOM approval shall be the sole responsibility of the Client. SolarSquare will provide technical consultancy support for the process; however, the Client understands that the process may cause delays in the project timeline and additional consultancy fees. The project execution will remain suspended until a mutual discussion is conducted to agree on a revised project timeline and Client completion of the infrastructure scope.")

heading("6. SUBSIDY")
item("a.", "Housing societies can receive a government subsidy of a maximum of 500 kilowatts, under the National portal for rooftop solar subsidy. Subsidy will be received based on the prevailing rate at the time of net metering ({{SUBSIDY}} based on ₹ {{SUBSIDY_PER_KWP}} / kWp).")
item("b.", "In case of row houses, if subsidy is availed by the individual unit, the overall max limit of subsidy will be reduced for already availed subsidy.")
item("c.", "SSE will be responsible to complete all necessary documentation and application of the subsidy. However, the disbursement of the subsidy falls entirely under the scope of MNRE. In case of delays, SSE will not be held responsible. SSE will facilitate the process until the subsidy is received by the consumer.")

heading("7. DESIGN & LAYOUT")
item("a.", "The 3D design will be focused on visualizing the solar PV installation and conducting shadow analysis, incorporating only the essential components required for the project. Any additional modifications or inclusion of non-essential elements for purely visualization purposes will extend the project timeline and incur extra design costs.")
item("b.", "Below is the list of documents that will be submitted upon the completion of the Solar PV project installation:")
for r_, t_ in zip(["i.", "ii.", "iii.", "iv.", "v.", "vi.", "vii."],
                  ["2D Solar PV Plant Layout", "Earthing Layout", "Lightning Arrestor Coverage Layout", "String Layout",
                   "Single Line Diagram of the Solar PV Project", "Module and Inverter Datasheets",
                   "Electrical Panel General Arrangement Drawings (GADs)"]):
    item(r_, t_, 2)
item("c.", "To ensure timely project completion, SolarSquare requests that the customer review and approve the submitted designs within seven (7) days of receipt. Any delay in approval beyond this period may require a corresponding extension of the project installation timeline.")

heading("8. WARRANTY")
item("a.", "The following OEM warranty is applicable for each solar component:")
for r_, t_ in zip(["i.", "ii.", "iii.", "iv."],
                  ["Modules: 12 Years for product and 25 years for 75% power output", "Inverter: {{INVERTER_WARRANTY}}",
                   "Structure: 05 Years and design life for 25 years",
                   "Balance of Material: 5 years, subject to O&M in the scope of SolarSquare, else it will be as per OEM."]):
    item(r_, t_, 2)
item("b.", "No warranty covers any mishandling, abused wear and tear, sabotage/force majeure conditions. SolarSquare shall transfer the warranty offered by the equipment manufacturer to Customer at no extra cost. Mishandling and abuse of wear and tear, if any, by SolarSquare representatives during the O&M period of SolarSquare is the responsibility of SolarSquare.")
item("c.", "Warranties shall be transferred post realization of Final Instalment as per the payment milestone in executive summary.")

heading("9. INSURANCE")
item("a.", "Erection All Risk policies for solar projects till commissioning are in the scope of SolarSquare Energy. Insurance policy for labour viz. PF/ ESIC or Workmen compensation policy during construction will be in the scope of SolarSquare Energy.")
item("b.", "Post-commissioning Insurance and 3rd party insurance is in the scope of the customer.")
item("c.", "Post-Commissioning, solar electricity generation may be impacted due to unforeseen force majeure conditions. Adequate insurance coverage to be obtained by the customer.")

heading("10. LIQUIDATED DAMAGES CLAUSE (IF APPLICABLE)")
item("a.", "Liquidated Damages (LD) shall be applicable at the rate of 0.02% per week on the value of the unexecuted work, calculated on a pro-rata basis, for delays beyond the 130th day (including a grace period of 10 days) from the date of release of the Purchase Order (PO) or receipt of advance payment, whichever is later.")
item("b.", "The total Liquidated Damages shall be capped at 1.5% of the value of the unexecuted work.")
item("c.", "The Liquidated Damages clause shall not be applicable in cases of delays arising from final commissioning, CEIG approvals, net-metering/{{DISCOM}} approvals, or any other circumstances beyond the reasonable control or purview of SolarSquare.")

heading("11. FORCE MAJEURE")
item("a.", "The following circumstances shall be regarded as Force Majeure events, provided they are beyond SolarSquare’s reasonable control, including but not limited to:")
para("“The act of God, war, strikes, riots, malicious damage, embargoes, refusal to grant licenses, civil commotion, windstorm & hails, explosion/ implosion, floods, cyclones, hurricane, earthquake, fire & smoke, vandalism & malicious mischief, damage from an aircraft or vehicle, theft, falling objects, weight of ice/ snow or sleet, water damage, lightning strikes, industrial disputes, abnormal weather condition such as lower irradiation, tempest, inundation, typhoon and tornado, impact due to rail or road vehicle or animal belonging to third party, subsidence/ landslide including rock slide, bursting and / or overflowing of water tanks, apparatus, leakage from Automatic Sprinkler Installation, Missile Testing Operation, Pollution or contamination resulting from any of the perils, bush fire, pandemic, change in tariff/electricity order, net metering norms, policy changes by government and any other circumstances beyond the reasonable control of SolarSquare”.", indent=1.4, italic=True)
item("b.", "Upon occurrence of a Force Majeure event, the obligation of SolarSquare shall be suspended during the subsistence of such event and SolarSquare will be entitled to suitable time extension not less than the period for which SolarSquare is prevented or delayed in complying with its obligation due to such force majeure, including a reasonable time required for de-mobilization/ re-mobilization/ manpower settlement period.")

heading("12. MISCELLANEOUS")
item("a.", "Changes in make and model of components will be permissible, subject to prior approval and confirmation of standard compliance. Any or all material supplied under this purchase order may be shifted/diverted from one location/premise/phase of Customer within geographical proximity.")
item("b.", "The SSE’s Operation and Maintenance (O&M) obligations shall commence only upon completion of commissioning and receipt of all payments due under the agreed payment milestones. Any delay in completion of the payment milestones shall correspondingly delay the commencement of O&M services.")
item("c.", "After solar project completion, any unutilized material other than billed as per unit or measurement, supplied by SolarSquare Energy shall be returned to SolarSquare Energy at FOC basis after site inspection & acceptance from CUSTOMER team and considered the property of SolarSquare Energy thereafter.")
item("d.", "**__Arbitration / Disputes:__** Any dispute, controversy, or claims arising out of or in connection with this Agreement including any question regarding its existence, validity or termination, shall be referred to and finally resolved by arbitration in accordance with the provision of the Indian Arbitration and Conciliation Act, 1996. The arbitration shall be conducted by a panel of three arbitrators appointed as follows:")
for r_, t_ in zip(["i.", "ii.", "iii.", "iv."], [
        "Each Party shall appoint one arbitrator, and the two arbitrators shall jointly appoint the third arbitrator.",
        "Venue: The venue of the arbitration shall be a non-exclusive jurisdiction of Mumbai. The arbitration proceeding shall be governed by the Indian Arbitration and Conciliation Act, 1996. The arbitration proceedings shall be conducted in English and the arbitral award shall be recorded in writing.",
        "Award: The arbitration award shall be final and binding on all of the Parties, and the Parties agree to be bound thereby and to act accordingly. The arbitrator shall have the power to award interest on any sums awarded. The arbitrator may award to a Party that substantially prevails on the merits, its costs, and reasonable expenses (including reasonable fees of its advisors/counsel).",
        "Judgment upon the award rendered may be entered in any court having jurisdiction, or application may be made to such court for a judicial recognition of the award or an order of enforcement thereof, as the case may be and to the extent permissible by law the Parties unconditionally waive their rights to challenge the award rendered by the arbitrator."]):
    item(r_, t_, 2)
item("e.", "Indemnity: Both parties agree to indemnify, defend, and hold harmless each other, their officers, employees, agents, and subcontractors from any claims, damages, losses, or expenses (including legal fees) arising out of or in connection with the project, to the extent caused by the negligence or willful misconduct of the indemnifying party.")
item("f.", "__Errors__: All errors and typographical errors/ omissions are subject to correction.")

heading("13. ENTIRE AGREEMENT")
para("The Purchase Order (“PO”) shall constitute the final and binding agreement between the Parties and shall supersede all prior discussions, communications, or agreements, whether oral or written, relating to the subject matter herein. In the event of any inconsistency or conflict between the PO and any prior agreement executed between the Parties, the terms of the PO shall prevail. All key details of the project shall be clearly communicated and expressly set out in the PO.", indent=0.6)

heading("14. APPENDICES")
para("All details given in the appendices are an integral part of this Offer:", indent=0.6)
for t_ in ["Appendix A1 – Scope of Material & Service", "Appendix A2 – Project Timelines",
           "Appendix A3 – General Technical Assumptions & Owner Support", "Appendix A4 – AMC Services"]:
    para(t_, indent=1.2, align="left", space_after=2)
doc.add_paragraph()
para("Thank You,", align="left", space_after=2)
para("Yours Sincerely,", align="left", space_after=30)
para("{{SSE_SIGNATORY}}", align="left", space_after=2)
para("{{SSE_DESIGNATION}}", align="left", space_after=2)
para("**SolarSquare Energy Private Limited**", align="left")
page_break()

# ───────────────────────── Appendix A1 ─────────────────────────
para("**__APPENDIX – A1: SCOPE OF MATERIALS & SERVICE:__**", align="left", space_after=6)
para("**BILL OF MATERIAL (BOM) – SCOPE OF SUPPLY & SERVICE – LT Works, PMC & Approvals**", align="center", size=10)
bom = [["Sr.No", "Item", "Make", "Specifications"],
       ["1", "Modules", "{{MODULE_MAKE}}", "{{MODULE_SPEC}}"],
       ["2", "Inverter", "{{INVERTER_MAKE}}", "{{INVERTER_SPEC}}"],
       ["3", "Structure", "WindPro 2.0 / Customised", "Pre-fabricated MMS on terrace roof raised {{STRUCTURE_HEIGHT}} height (Penetrating / Non-Penetrating process with strip foundation)\nMMS Structure HDGI / Galvalume and design as per IS-875-2015 (Part-3) and SS-304 Fasteners"],
       ["4", "DC Cables", "Finolex / RR Kabel / Equivalent", "4 SQMM Multi-stranded Copper Cable, Unarmored UV Protected & Flame retardant\nEN-50618 Certified"],
       ["5", "DC Connectors", "Stäubli / Equivalent", "For 4 sqmm DC cable, approved for 1000 V DC"],
       ["6", "Earth Rods", "Ratneshwar / iTorrent / Equivalent", "Maintenance Free Chemical Earthpits with Copper Bonded Earth rods of 1.5 meter long, 17.2 mm diameter and 250 microns coating."],
       ["7", "Earth Conductor", "Reputed", "25X3 mm GI strips (as per IS3043)"],
       ["8", "Lightning Arrestor (L.A.)", "Ratneshwar / iTorrent / Equivalent", "Conventional L.A., Single Spike"],
       ["9", "L.A. Conductor", "Reputed", "25X3 mm GI strips (as per IEC 62305)"],
       ["10", "Cable Management System", "Reputed", "HDPE DWC UV Protected Conduits for DC cables\nPerforated GI cable trays for Inverter cluster"],
       ["11", "AC Cables", "KEI / Equivalent", "{{AC_CABLE_SPEC}}"],
       ["12", "AC Junction Box", "SSE Standard", "**Switchgears:** L&T / Equivalent\n**Type:** MCBs / MCCBs (Thermal magnetic)\n**Type-II SPD:** Phoenix contact / Equivalent"],
       ["13", "AC Termination", "Dowells / Comet / Jainson / Equivalent", "**Lugs:** Aluminum / Copper lugs – Pin / Ring type as per design\n**Glands:** PG glands / Double compression weather proof glands as applicable"],
       ["14", "Water Pipeline", "Astral / Equivalent", "UPVC pipes and fitting, up to 1 inch size (as per design)"],
       ["15", "Water Pump", "Kirloskar / Crompton / Equivalent", "up to 1 HP (as per design)"],
       ["16", "Miscellaneous", "Reputed", "U.V. grade Nylon cable ties, S.S. cable ties, communication cable"],
       ["17", "Safety Lifeline (If applicable)", "SSE Standard", "Safety posts, 8 mm rope, SS304 material"],
       ["18", "Walkway (If applicable)", "Fibrograt / Aeron / Silvera engineering / Equivalent", "F.R.P. material, 300 mm width, mesh type"],
       ["19", "Handrail (If applicable)", "SSE Standard", "M.S. fabricated handrail, up to 800 mm height, painted finish"],
       ["20", "PV-DG Synchronization (Optional)", "eSenz / TrackSo / Equivalent", "PV-DG controller with LAN / wi-fi / simcard based internet connectivity, RS485 communication and with remote monitoring facility"],
       ["21", "Exclusion", "—", "**(1) Water Supply:** Provision of water during solar plant installation and for module cleaning during the maintenance period.\n**(2) Internet Connection:** Availability of an active internet connection for the remote plant monitoring system.\n**(3) Electricity Supply:** Provision of electricity during plant installation and the maintenance period.\n**(4) Service Lift Access:** Availability of a service lift for shifting materials to the terrace during solar project installation and maintenance.\n**(5) Storage Space:** Secure storage space for storing project materials.\n**(6) Roof Access:** Safe and secure access to the roof.\n**(7) Meter merging:** This includes material and labour costs"]]
table(bom, [1.3, 3.2, 3.6, 8.9], aligns=["center", "left", "center", "left"], bold_first_col=True, size=9)

para("**__SCOPE OF SERVICE:__**", align="left", space_after=6)
sos = [["#", "Description", "Design", "Supply", "Installation"],
       ["", "**Supply & Erection of Core Solar Project Items**", "", "", ""],
       ["1", "Design and Engineering", "SolarSquare", "SolarSquare", "SolarSquare"],
       ["2", "Modules & Inverter", "SolarSquare", "SolarSquare", "SolarSquare"],
       ["3", "Module Mounting Structures", "SolarSquare", "SolarSquare", "SolarSquare"],
       ["4", "LT Panels", "SolarSquare", "SolarSquare", "SolarSquare"],
       ["5", "AC & DC Cables", "SolarSquare", "SolarSquare", "SolarSquare"],
       ["6", "GI Earthing", "SolarSquare", "SolarSquare", "SolarSquare"],
       ["", "**Legal and Liaising Scope**", "", "", ""],
       ["1", "All Statutory Fee (Other than Net Metering Application, CT & Meter Testing Fees)", "-", "Customer", "-"],
       ["2", "Net metering – Tech & Admin Support", "-", "SolarSquare", "-"],
       ["3", "Net Meter with LT/CT Box", "-", "SolarSquare", "-"],
       ["4", "Documents/authorization for Approvals", "-", "Customer", "-"],
       ["5", "Plant Asset Insurance Post Commissioning", "-", "Customer", "-"]]
table(sos, [1.0, 7.6, 2.6, 2.6, 2.6], aligns=["center", "left", "center", "center", "center"], size=9.5)
page_break()

# ───────────────────────── Appendix A2 ─────────────────────────
para("**__APPENDIX – A2: PROJECT TIMELINES:__**", align="left", space_after=6)
para("OB = Order Booking date ({{OB_DATE}}); OC = Order Confirmed date (design approved, expected {{OC_DATE}}). Indicative calendar dates are shown in brackets.", italic=True, size=9.5, align="left")
tl = [["Stage", "Description", "Start", "End", "Dependency"],
      ["ORDER BOOKING (OB)", "PO signing\nAdvance receipt", "-", "-", "Customer – Payments"],
      ["PROJECT HANDOVER", "Handover call between stakeholders", "OB+1\n{{T1_S}}", "OB+1\n{{T1_E}}", "Customer – document submission"],
      ["DETAILED ENGINEERING VISIT", "Layout mapping", "OB+3\n{{T2_S}}", "OB+5\n{{T2_E}}", "Customer – Permission and site access"],
      ["DESIGN SUBMISSION", "Module layout | SLD | 3-D Model", "OB+6\n{{T3_S}}", "OB+10\n{{T3_E}}", ""],
      ["DESIGN APPROVAL", "Module layout | SLD | 3-D Model", "OB+11\n{{T4_S}}", "OB+14\n{{T4_E}}", "Customer – Approval or comments for revision"],
      ["**ORDER CONFIRMED (OC)**", "", "", "", ""],
      ["MATERIAL DELIVERY", "Solar Panel | Inverter | MMS | Rest BOS", "OC+10\n{{T5_S}}", "OC+50\n{{T5_E}}", "Customer – Payments"],
      ["INSTALLATION", "Material Shifting, Earthing, Structure Erection, Module & Inverter installation, Cable Routing, Termination", "OC+30\n{{T6_S}}", "OC+70\n{{T6_E}}", "Customer – Site access"],
      ["NET METERING", "WCR Submission, Meter Testing, Meter Installation", "OC+70\n{{T7_S}}", "OC+100\n{{T7_E}}", "DISCOM"],
      ["METER MERGING", "Meter Merging (if applicable)", "OC+100\n{{T8_S}}", "OC+110\n{{T8_E}}", "DISCOM"],
      ["**SOLAR GENERATION**", "", "", "", ""],
      ["SOLAR BILL", "Solar generation reflection in actual bill", "OC+130\n{{T9_S}}", "OC+160\n{{T9_E}}", "DISCOM"],
      ["**BILL CORRECTION**", "", "", "", ""],
      ["BILL CORRECTION", "Name Change application (if applicable)", "OC+0\n{{T10_S}}", "OC+30\n{{T10_E}}", "DISCOM & Customer – documents"],
      ["BILL CORRECTION", "Load Change application (if applicable)", "OC+30\n{{T11_S}}", "OC+70\n{{T11_E}}", "DISCOM & Customer – documents"]]
table(tl, [3.6, 5.2, 2.2, 2.2, 3.8], aligns=["left", "center", "center", "center", "center"], size=9)
page_break()

# ───────────────────────── Appendix A3 ─────────────────────────
para("**APPENDIX A3: GENERAL TECHNICAL ASSUMPTIONS AND OWNER SUPPORT:**", align="left", space_after=6)
a3 = [
    ("1. ELECTRICAL WORKS RELATED:", [
        "Evacuation is fixed at the Internal LV Distribution Panel.",
        "DC Cables to be routed through C-section of structures. Conduits and cable trays will be used at cross-over only.",
        "Routing: Use of existing infrastructure viz. cable trays, ducts, and trenches shall be permitted. Cable Routing via outside walls shall be permitted. Armored AC Cable will be routed via wall linings using cable tray as per specification.",
        "Wall-mounting or structural-mounting of equipment e.g. Inverters/ DCJB/ ACJB is permissible.",
        "Planned shutdown as mutually agreed between Customer and SolarSquare teams, for termination of solar power cables within existing Customer electrical panels shall be permitted.",
        "Evacuation shall be done at the evacuation/ spare feeder panel through the cabling. Spare feeder has been included in SolarSquare Scope.",
        "Sizing of switchgears on solar generation will be as per the short circuit calculations on generation side as per standard available.",
        "Customer shall ensure that the switchgear panel is provisioned with a spare LT Panel Feeder for solar power evacuation at Customer premises and that it has enough capacity cables for termination and to carry the solar power to the main powerhouse in case the load at switchgear panel isn’t available.",
        "Power source points on the ground (2 x 16A) shall be provided by the Customer. The SolarSquare team needs to make further arrangements.",
        "Any change in the project capacity shall be adjusted on a pro-rata basis, with a pro-rata reduction in subsidy amount. This shall be detailed during the detailed engineering phase.",
        "Any infrastructural additions discovered at a later stage due to load bearing limitation of the underlying members on the roof, will be charged additionally for design, material and service. Impact of such a discovered change will be adjusted towards project extension on a pro-rata basis."]),
    ("2. EARTHING RELATED:", [
        "Earth Pits will be allowed to be installed next to the building area periphery. Digging/ breaking (if needed) for excavation, shall be allowed by Customer.",
        "Earthing pit to point of earthing termination size (earthing strips) and quantity to be mentioned."]),
    ("3. CIVIL RELATED:", [
        "Usage of existing hydra, trolleys & forklifts for material shifting to be permitted.",
        "Civil or mechanical or any other modifications in and around solar project installation will be in scope of the customer.",
        "Any obstacles, parapet extensions, rebar, civil structures, mechanical equipment, objects etc. causing shadow shall be shifted by Customer. Area to be confirmed by SolarSquare as per site conditions.",
        "Road cutting/ crossing for cable wherever applicable through hume-pipes to accommodate the solar AC cables will be in scope for the customer."]),
    ("4. OTHERS:", [
        "Water, power, internet near the installation area/ inverter cluster during construction shall be provided by Customer. Nearest point within 25m vicinity of the installation area.",
        "Security of the solar power equipment during and after construction shall be in scope of Customer. Lockable storage space shall be provided."]),
    ("5. PERSONNEL:", [
        "Gate Entry procedure for both Solar Project Personnel & workers will be pre-established by an appointed Customer representative. 24-hour entry during and post-construction shall be allowed. PF/ ESIC/ Workers Insurance will be provided by SolarSquare, as applicable.",
        "The customer site maintenance team will provide all Work Permits required for site work one day prior. SolarSquare personnel shall not be required to apply or request for such permits. Plant workman & HSE policy to be shared by Customer engineering team.",
        "Work Permit from 7 am to 7 pm shall be provided. Any deviations required by SolarSquare need to be intimated in advance.",
        "Extra caution: Hot work like cutting, welding and other fabrication work at pre-designated areas in site only.",
        "Drilling and anchor bolting where applicable e.g. cable routing along/ through the outer-walls.",
        "Work with pre-agreed set of equipment (safety-shoes, helmets, gloves where essential, welding safety eye-glasses).",
        "To work on Sundays/ holidays (if and when necessary).",
        "Share any existing contractor/worker related policies/requirements.",
        "Access to drinking water for the workers will be provided.",
        "SolarSquare shall make their own accommodation and other arrangements during construction."]),
    ("6. MACHINE AND MATERIAL ON SITE RELATED:", [
        "__INTRO__Following information will be provided by the Customer within 3-days of issuance of PO (as per plant policy to be confirmed with Customer Engineering team):",
        "Procedure for entry/ exit of items on returnable basis e.g. machines/ tools/ instruments shall be based on invoice/ challans/ applicable sales documentation.",
        "Separate permissions are needed for SolarSquare to take out the extra-material brought on site post commissioning.",
        "Entry/Exit procedure of material trucks/ trolleys/ other vehicles.",
        "Material entry, unloading and transfer to site.",
        "Existing forklifts, cranes, hydra, JCB, poclain, push trolleys, if any, will not be made available for usage for Solar power Project.",
        "Secured open storage space for Modules and a lockable storage space of ~ 10 sqm/ 50 kWp for ~100 days."]),
    ("7. TECHNICAL SUPPORT REQUIRED FROM CUSTOMER – DOCUMENTATION:", [
        "__INTRO__Following documents will be shared by Customer within 7-days of PO:",
        "Cover Letters/ Application letters for MNRE, CEIG and Discom registrations, requests and approvals as per applicable scope.",
        "Board resolution in favour of officer authorized to sign application to MNRE.",
        "Details of Head office, Branch Offices and site offices (Address, email, fax, landline).",
        "Land ownership documents (along with details of Issuing Authority, Issuing Date and Document number).",
        "Details of Term-Loan application / Declaration that Customer has (not applied/Intention to apply for Loan).",
        "Previous Electricity bills in soft copy.",
        "Electrical Single Line Diagram in DWG format.",
        "Approval letters from EB for existing connection.",
        "Details of Existing meter and CT/PT installed. Test certificates to be provided as well.",
        "Approval letter from CEIG for SLD (with LT details) and Final Charging permission.",
        "Approved drawings submitted to CEIG in both DWG/ PDF format.",
        "Structural Stability Certificate. Plant layout in DWG format.",
        "Water Test Report.",
        "Water tapping point & Switch board on terrace.",
        "Store Space for Modules and MMS on the Ground level and material security for minimum 20 days."]),
]
for head, items in a3:
    para(f"**{head}**", indent=0.2, align="left", keep=True)
    n = 0
    for t_ in items:
        if t_.startswith("__INTRO__"):
            para(t_[9:], indent=0.6)
            continue
        item(f"{'abcdefghijklmnopqrstuvwxyz'[n]}.", t_)
        n += 1
page_break()

# ───────────────────────── Appendix A4 (AMC) ─────────────────────────
para("**APPENDIX A4: AMC Services**", align="left", space_after=6)
para("**__AMC Scope Inclusions:__**", align="left")
table([["#", "AMC Scope of Service"], ["1", "Daily remote monitoring"], ["2", "4 x Preventive maintenance visit/ year"],
       ["3", "18-20 Cleaning Cycles/ Year"]], [1.0, 8.0], aligns=["center", "left"])
para("**__AMC Payment T&Cs:__**", align="left")
item("a.", "{{AMC_YEARS}} Years CMC is in the Scope of SolarSquare (incl. cleaning).")
item("b.", "From year {{AMC_NEXT_YEAR}} onwards the AMC is to be negotiated.")
para("**__Specific Scope of Customer:__**", align="left")
para("Customer shall be responsible for following activities:", indent=0.2)
for lab, t_ in zip("abcdefgh", [
        "Safety and security of Solar PV plants. Prevent access by unauthorized personnel.", "Insurance cover after commissioning.",
        "Allow unhindered access to site and generation data to SolarSquare for O&M activities.",
        "Arrange water as per recommended quality by module manufacturer.",
        "Provide power supply connections on each rooftop/ ground installation area.",
        "Dedicated internet connection (at least 1 Mbps) on each inverter-cluster area.",
        "Provide road permits/waybills & other documentary support for transportation of spares to site and return of faulty items back to OEMs.",
        "Any additional spares shall cost at actual. The cost of reinstating spares shall be compensated by Customer at actuals."]):
    item(f"{lab}.", t_)
para("**__Specific Scope of SolarSquare:__**", align="left")
para("Contractor shall be responsible for following activities:", indent=0.2)
for lab, t_ in zip("abcdefg", [
        "Regular monitoring of plant performance.", "Remote plant monitoring, engineering & analytics team at Mumbai HQ.",
        "Periodic preventive maintenance every year as covered in AMC scope above.", "Submit an annual O&M report.",
        "For raised structure (height >3 ft) water requirement is ~15 Ltr./kWp/cleaning cycle.",
        "For flush mount structure (height <3 ft) water requirement is ~12 Ltr./kWp/cleaning cycle.",
        "SolarSquare provides a water leakage guarantee of up to ₹1,00,000 against any leakage arising specifically from the roof-drilling and anchoring points created during the solar installation process for 1 year."]):
    item(f"{lab}.", t_)

doc.save(OUT)

# <w:zoom> must carry w:percent (schema-required); the source template only has w:val="bestFit"
import io, zipfile
_src = zipfile.ZipFile(io.BytesIO(OUT.read_bytes())); _buf = io.BytesIO()
with zipfile.ZipFile(_buf, "w") as _zo:
    for _i in _src.infolist():
        _d = _src.read(_i.filename)
        if _i.filename == "word/settings.xml":
            _d = _d.replace(b'<w:zoom w:val="bestFit"/>', b'<w:zoom w:val="bestFit" w:percent="100"/>')
        _zo.writestr(_i, _d, compress_type=zipfile.ZIP_DEFLATED)
OUT.write_bytes(_buf.getvalue())
print("PO template:", OUT, OUT.stat().st_size, "bytes")
