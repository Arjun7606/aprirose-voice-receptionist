import { Award } from "lucide-react";
import { useState } from "react";
import { APRIROSE_KNOWLEDGE_BASE } from "../data/apriroseKnowledge";

export function KnowledgeBase() {
  const [kbSubTab, setKbSubTab] = useState<
    "products" | "mfi" | "offices" | "history" | "compliance"
  >("products");
  return (
    <div className="bg-white rounded-2xl border border-[#D5E0DF] p-5 shadow-2xs space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 pb-3 border-b border-[#E6EEEE]">
        {(
          [
            ["products", "Products & brands"],
            ["mfi", "Grades & specifications"],
            ["offices", "Offices & markets"],
            ["history", "Our story"],
            ["compliance", "Company policies"],
          ] as [typeof kbSubTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setKbSubTab(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              kbSubTab === id
                ? "bg-[#B08448] text-white"
                : "bg-[#F2F6F5] text-[#35565B] hover:bg-[#E3ECEB]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Sub-tab: Products & brands */}
      {kbSubTab === "products" && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {APRIROSE_KNOWLEDGE_BASE.productsAndPortfolio.polymers.map(
              (poly) => (
                <div
                  key={poly.group}
                  className="p-3.5 rounded-xl bg-[#F6F9F8] border border-[#D5E0DF]"
                >
                  <h4 className="font-serif-editorial font-semibold text-sm text-[#0D3438]">
                    {poly.group}
                  </h4>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {poly.subtypes.map((s) => (
                      <span
                        key={s}
                        className="px-2 py-0.5 rounded bg-white border border-[#C6D6D5]  text-[11px]"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 text-[#4A6B70]">
                    <strong>Applications:</strong>{" "}
                    {poly.applications.join(", ")}
                  </p>
                  <p className="mt-1 text-[11px]  text-[#0D3438]">
                    {poly.publicRangeSummary}
                  </p>
                </div>
              ),
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-[#F6F9F8] border border-[#D5E0DF]">
              <h4 className="font-semibold text-[#0D3438] mb-1.5">
                Industrial Chemicals & PU
              </h4>
              <ul className="space-y-1 text-[#35565B]">
                {APRIROSE_KNOWLEDGE_BASE.productsAndPortfolio.chemicals.map(
                  (c) => (
                    <li key={c}>• {c}</li>
                  ),
                )}
              </ul>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F6F9F8] border border-[#D5E0DF]">
              <h4 className="font-semibold text-[#0D3438] mb-1.5">
                Additives & Bulk Commodities
              </h4>
              <ul className="space-y-1 text-[#35565B]">
                {APRIROSE_KNOWLEDGE_BASE.productsAndPortfolio.additivesAndMasterbatches.map(
                  (a) => (
                    <li key={a}>• {a}</li>
                  ),
                )}
              </ul>
              <h5 className="font-semibold text-[#0D3438] mt-3 mb-1">
                Bulk Commodities
              </h5>
              <p className="text-[#35565B]">
                {APRIROSE_KNOWLEDGE_BASE.productsAndPortfolio.bulkCommodities.join(
                  " · ",
                )}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F6F9F8] border border-[#D5E0DF]">
              <h4 className="font-semibold text-[#0D3438] mb-1.5">
                Our brands
              </h4>
              <p className="text-[#35565B] mb-2">
                <strong>Polymers:</strong>{" "}
                {APRIROSE_KNOWLEDGE_BASE.productsAndPortfolio.publishedBrands.polymers.join(
                  ", ",
                )}
              </p>
              <p className="text-[#35565B] mb-2">
                <strong>Chemicals:</strong>{" "}
                {APRIROSE_KNOWLEDGE_BASE.productsAndPortfolio.publishedBrands.chemicals.join(
                  ", ",
                )}
              </p>
              <p className="text-[11px] text-[#68878B] italic">
                {
                  APRIROSE_KNOWLEDGE_BASE.productsAndPortfolio.publishedBrands
                    .boundaryNote
                }
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab: Grades & specifications */}
      {kbSubTab === "mfi" && (
        <div className="space-y-3 text-xs">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
            <strong>Grade information:</strong> MFI test temperature/load
            conditions are not specified in these reference lines. Exact grade
            selection, food-contact status, pressure suitability, and COA
            require manufacturer TDS and commercial review.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0D3438] text-white text-[11px] uppercase tracking-wider">
                  <th className="py-2.5 px-3 rounded-tl-lg">Family</th>
                  <th className="py-2.5 px-3">Grade / Process</th>
                  <th className="py-2.5 px-3">MFI / Reference Range</th>
                  <th className="py-2.5 px-3 rounded-tr-lg">
                    Typical Applications
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5ECEB]">
                {APRIROSE_KNOWLEDGE_BASE.historicalMfiGrades.map((g, i) => (
                  <tr key={i} className="hover:bg-[#F4F8F7]">
                    <td className="py-2 px-3  font-semibold text-[#0D3438]">
                      {g.family}
                    </td>
                    <td className="py-2 px-3 font-semibold">{g.gradeType}</td>
                    <td className="py-2 px-3  text-[#B08448] font-medium">
                      {g.mfiOrSpec}
                    </td>
                    <td className="py-2 px-3 text-[#4A6B70]">
                      {g.applications}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab: Offices & Markets */}
      {kbSubTab === "offices" && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {APRIROSE_KNOWLEDGE_BASE.offices.map((off) => (
              <div
                key={off.id}
                className="p-3.5 rounded-xl bg-[#F6F9F8] border border-[#D5E0DF] space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-serif-editorial font-semibold text-sm text-[#0D3438]">
                    {off.city}, {off.country}
                  </span>
                  <span className="text-[10px]  px-2 py-0.5 rounded bg-[#0D3438] text-white">
                    {off.role}
                  </span>
                </div>
                <p className="text-[#35565B]">{off.address}</p>
                <div className="flex flex-wrap gap-3 pt-1  text-[11px] text-[#0D3438]">
                  <span>Tel: {off.phone}</span>
                  <span>Email: {off.email}</span>
                </div>
                {off.notes && (
                  <p className="text-[11px] text-[#68878B] italic pt-0.5">
                    {off.notes}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="p-3.5 rounded-xl bg-[#F6F9F8] border border-[#D5E0DF]">
            <h4 className="font-semibold text-[#0D3438] mb-2">
              Markets we serve
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {APRIROSE_KNOWLEDGE_BASE.selectedMarkets.map((m) => (
                <span
                  key={m}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#C6D6D5] text-[#0D2B2F] font-medium"
                >
                  {m}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab: Timeline & Customer Testimonials */}
      {kbSubTab === "history" && (
        <div className="space-y-4 text-xs">
          <div>
            <h4 className="font-serif-editorial font-semibold text-sm text-[#0D3438] mb-2">
              Our journey
            </h4>
            <div className="space-y-2">
              {APRIROSE_KNOWLEDGE_BASE.companyOverview.historicalTimeline.map(
                (item) => (
                  <div
                    key={item.year}
                    className="flex items-start gap-3 p-2.5 rounded-xl bg-[#F6F9F8] border border-[#E2ECEB]"
                  >
                    <span className=" font-bold text-[#B08448] px-2 py-0.5 bg-white rounded border border-[#DEC9A8]">
                      {item.year}
                    </span>
                    <span className="text-[#2D4D52]">{item.event}</span>
                  </div>
                ),
              )}
            </div>
          </div>

          <div>
            <h4 className="font-serif-editorial font-semibold text-sm text-[#0D3438] mb-2 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[#B08448]" />
              Customer testimonials
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {APRIROSE_KNOWLEDGE_BASE.customerTestimonials.map((t) => (
                <div
                  key={t.person}
                  className="p-3.5 rounded-xl bg-[#F6F9F8] border border-[#D5E0DF]"
                >
                  <div className="font-semibold text-[#0D3438]">
                    {t.person} —{" "}
                    <span className="text-[#B08448]">
                      {t.role}, {t.company}
                    </span>
                  </div>
                  <p className="text-[#35565B] mt-1 leading-relaxed">
                    {t.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab: Compliance & Sustainability Policies */}
      {kbSubTab === "compliance" && (
        <div className="space-y-3 text-xs">
          {APRIROSE_KNOWLEDGE_BASE.compliancePolicies.map((pol) => (
            <div
              key={pol.id}
              className="p-4 rounded-xl bg-[#F6F9F8] border border-[#D5E0DF] space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-serif-editorial font-semibold text-sm text-[#0D3438]">
                  {pol.title}
                </h4>
                <span className=" text-[11px] px-2.5 py-0.5 rounded bg-white border border-[#C6D6D5] text-[#4A6B70]">
                  {pol.coverageOrDate}
                </span>
              </div>
              <p className="font-medium text-[#2D4D52]">{pol.summary}</p>
              <ul className="space-y-1 text-[#4A6B70] pt-1">
                {pol.highlights.map((h, i) => (
                  <li key={i}>• {h}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
