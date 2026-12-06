// Role families, grouped for the filter.
//
// GROUPS and FAMILIES set what the page shows, in that order. MATCH_ORDER sets
// which pattern is tried first, which is different: "Product Designer" must be
// tried as design before product, "Data Engineer" as data before engineering,
// "Solutions Engineer" as pre-sales before engineering. The title is tried
// first; if nothing matches, the department is tried the same way.

export const GROUPS = [
  { id: "engineering", name: "Engineering" },
  { id: "data", name: "Data & AI" },
  { id: "product", name: "Product & design" },
  { id: "sales", name: "Sales & partnerships" },
  { id: "marketing", name: "Marketing" },
  { id: "customer", name: "Customer success & support" },
  { id: "operations", name: "Operations & strategy" },
  { id: "finance", name: "Finance, risk & legal" },
  { id: "people", name: "People & HR" },
  { id: "other", name: "Other" },
];

const F = (id, group, name, pattern) => ({ id, group, name, pattern });

export const FAMILIES = [
  F("eng_backend", "engineering", "Backend", /\b(back[- ]?end|server[- ]side|api engineer|distributed systems|java developer|golang|go developer|python developer|node(\.js)? developer)\b/i),
  F("eng_frontend", "engineering", "Frontend", /\b(front[- ]?end|ui engineer|web developer|react developer|angular)\b/i),
  F("eng_fullstack", "engineering", "Full stack", /\bfull[- ]?stack\b/i),
  F("eng_mobile", "engineering", "Mobile", /\b(android|ios|mobile|flutter|react native)\b/i),
  F("eng_devops", "engineering", "DevOps, SRE & cloud", /\b(devops|dev ops|sre|site reliability|cloud (engineer|architect|ops)|infrastructure|platform engineer|kubernetes|network engineer|systems engineer|production engineer|release engineer|database administrator|dba)\b/i),
  F("eng_security", "engineering", "Security", /\b(security|appsec|infosec|penetration|soc analyst|cyber|threat|vulnerability)\b/i),
  F("eng_qa", "engineering", "QA & testing", /\b(qa|quality assurance|quality engineer|sdet|test(ing)? engineer|tester|automation test)\b/i),
  F("eng_embedded", "engineering", "Embedded & hardware", /\b(embedded|firmware|hardware|electronics|vlsi|asic|fpga|rtl|silicon|chip|pcb|robotics|mechanical engineer|electrical engineer)\b/i),
  F("eng_management", "engineering", "Engineering management", /\b(engineering manager|manager,? (software )?engineering|head of engineering|director,? (of )?engineering|vp,? (of )?engineering|vice president,? engineering|cto|chief technology)\b/i),
  F("eng_general", "engineering", "Software engineering", /\b(engineer(ing)?|developer|sde|swe|programmer|architect|technical lead|tech lead|member of (the )?technical staff|coder)\b/i),

  F("ml_ai", "data", "ML & AI engineering", /\b(machine learning|ml|ai engineer|ai research|applied (ai|ml|scientist)|deep learning|llm|nlp|computer vision|research scientist|generative ai|genai|mlops)\b/i),
  F("data_science", "data", "Data science", /\b(data scien(ce|tist)|decision scien(ce|tist)|statistician|quantitative (analyst|researcher)|quant)\b/i),
  F("data_engineering", "data", "Data engineering", /\b(data engineer|analytics engineer|etl|data platform|data warehouse|big data)\b/i),
  F("data_analytics", "data", "Analytics & BI", /\b(data analyst|product analyst|analytics|business intelligence|bi (analyst|developer|engineer)|insights|reporting analyst|data visuali[sz]ation)\b/i),

  F("product_management", "product", "Product management", /\b(product manager|product owner|product lead|head of product|director,? product|vp,? product|group product|product management|apm)\b/i),
  F("program_management", "product", "Program & project management", /\b(program manager|programme manager|project manager|tpm|technical program|delivery (manager|lead|director)|scrum master|pmo)\b/i),
  F("ux_ui_design", "product", "Product & UX design", /\b(product designer|ux|ui designer|ui\/ux|interaction designer|design (lead|manager|director)|head of design|experience designer)\b/i),
  F("ux_research", "product", "UX research", /\b(ux researcher|user research(er)?|design research(er)?)\b/i),
  F("visual_design", "product", "Visual & brand design", /\b(graphic designer|visual designer|brand designer|motion (designer|graphics)|illustrat\w*|video editor|creative (designer|director)|animator|3d artist|artist)\b/i),

  F("sales_ae", "sales", "Account executives & sales", /\b(account executive|enterprise sales|sales (manager|lead|director|head|executive|specialist|representative)|head of sales|regional sales|area sales|sales)\b/i),
  F("sales_sdr", "sales", "Sales development (SDR)", /\b(sdr|bdr|sales development|business development representative|inside sales|lead generation)\b/i),
  F("solutions_presales", "sales", "Solutions & pre-sales", /\b(solutions? (engineer|architect|consultant)|sales engineer|pre-?sales|forward deployed|field engineer|value engineer)\b/i),
  F("account_management", "sales", "Account management", /\b(account manager|account management|key accounts?|relationship manager|client partner|client (lead|director))\b/i),
  F("bizdev_partnerships", "sales", "Business development & partnerships", /\b(business development|partnerships?|alliances?|channel (manager|partner)|ecosystem|account development)\b/i),
  F("sales_field", "sales", "Field sales", /\b(field sales|offline|merchants?|feet on street|fos|territory sales|channel sales|distributor)\b/i),
  F("sales_ops", "sales", "Sales operations & deal desk", /\b(deal (desk|pricing|strategist)|sales operations|revenue operations|revops|pricing (analyst|strategist|manager)|sales enablement|gtm operations)\b/i),

  F("marketing_growth", "marketing", "Growth & performance", /\b(growth|performance marketing|seo|sem|paid (media|marketing|social)|acquisition|demand gen(eration)?|lifecycle|crm (marketing|manager)|retention marketing|digital marketing)\b/i),
  F("marketing_content", "marketing", "Content & social", /\b(content|copywriter|writer|editor|social media|community)\b/i),
  F("marketing_product", "marketing", "Product marketing", /\bproduct marketing\b/i),
  F("marketing_brand_pr", "marketing", "Brand, PR & communications", /\b(brand (manager|marketing|lead|strategist)|communications?|pr|public relations|events?|government relations|public policy|policy (manager|lead|director))\b/i),
  F("marketing_general", "marketing", "Marketing", /\bmarketing\b/i),

  F("customer_success", "customer", "Customer success", /\b(customer success|csm|implementation|onboarding|technical account manager|customer engagement|client success)\b/i),
  F("customer_support", "customer", "Customer support", /\b(support|customer service|helpdesk|help desk|customer experience|cx|customer care|call cent(er|re)|contact cent(er|re))\b/i),

  F("ops_business", "operations", "Strategy & business operations", /\b(business operations|bizops|strategy|strategic|chief of staff|founder'?s office|business analyst|corporate development|consultant|consulting)\b/i),
  F("ops_supply_chain", "operations", "Supply chain & logistics", /\b(supply chain|logistics|warehouse|procurement|sourcing|fulfil?ment|inventory|fleet|last mile|dispatch)\b/i),
  F("ops_field", "operations", "Field & on-ground", /\b(field (operations|executive|officer)|city (manager|lead|head)|cluster (manager|head)|area manager|store manager|retail|on[- ]ground|territory)\b/i),
  F("ops_general", "operations", "Operations & admin", /\b(operations?|ops|admin\w*|office manager|executive assistant|facilities|workplace|receptionist|coordinator)\b/i),

  F("finance", "finance", "Finance & accounting", /\b(financ\w*|accountant|accounting|accounts (payable|receivable)|ar analyst|ap analyst|collections|fp&a|treasury|tax|audit|controller|payroll|investment|credit|underwrit\w*|portfolio|wealth|billing|revenue (accountant|operations))\b/i),
  F("risk_compliance", "finance", "Risk & compliance", /\b(risk|compliance|fraud|aml|kyc|regulatory|governance)\b/i),
  F("legal", "finance", "Legal", /\b(legal|counsel|lawyer|attorney|paralegal|contracts? manager|company secretary)\b/i),

  F("recruiting", "people", "Recruiting", /\b(recruit\w*|talent acquisition|sourcer|sourcing specialist)\b/i),
  F("hr", "people", "HR & people operations", /\b(hr|human resources|people (partner|operations|ops|team|business)|hrbp|learning (and|&) development|l&d|compensation|benefits|total rewards|employee experience)\b/i),

  F("it_support", "other", "IT support & admin", /\b(it support|it (engineer|specialist|administrator|helpdesk|manager)|system administrator|sysadmin|desktop support|end user computing)\b/i),
  F("healthcare", "other", "Healthcare & clinical", /\b(doctor|nurse|infirmi\w*|clinical|medical|m[ée]dical|pharmac\w*|physician|therap\w*|dentist|dietitian|nutritionist)\b/i),
  F("lab_science", "other", "Science & laboratory", /\b(laborato\w*|laborat\w*|laborant\w*|lab (technician|analyst|assistant|manager)|technici[ae]n\w*|scientist|chemist|chemistry|microbiolog\w*|biolog\w*|biochem\w*|analytical|sample|specimen|toxicolog\w*|molecular)\b/i),
  F("education", "other", "Teaching & training", /\b(teacher|tutor|trainer|instructor|faculty|curriculum|academic|educator|mentor)\b/i),
];

export const OTHER_FAMILY = { id: "other", group: "other", name: "Other" };

const byId = new Map(FAMILIES.map((f) => [f.id, f]));

// Most specific first; see the note at the top.
const MATCH_ORDER = [
  "eng_management", "marketing_product", "ux_research", "ux_ui_design", "visual_design",
  "solutions_presales", "ml_ai", "data_science", "data_engineering", "data_analytics",
  "eng_security", "eng_qa", "eng_devops", "eng_mobile", "eng_embedded", "eng_frontend",
  "eng_fullstack", "eng_backend", "it_support", "eng_general",
  "program_management", "product_management", "recruiting", "hr",
  "sales_sdr", "sales_ops", "account_management", "customer_success", "sales_field", "sales_ae", "bizdev_partnerships",
  "marketing_growth", "marketing_content", "marketing_brand_pr", "marketing_general",
  "customer_support", "legal", "risk_compliance", "finance",
  "healthcare", "lab_science",
  "ops_supply_chain", "ops_field", "ops_business", "ops_general",
  "education",
].map((id) => byId.get(id));

export function classifyRole(title, department) {
  for (const text of [title, department]) {
    if (!text) continue;
    for (const family of MATCH_ORDER) if (family.pattern.test(text)) return family.id;
  }
  return OTHER_FAMILY.id;
}

/** What the page needs: groups, and families with their group, in display order. */
export const roleCatalog = () => ({
  roleGroups: GROUPS,
  roles: [...FAMILIES, OTHER_FAMILY].map(({ id, group, name }) => ({ id, group, name })),
});
