import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
} from "@react-pdf/renderer";
import { correctionView, blocksOf, isComplete } from "./excerpt";
import { subscriptRuns, pdfSafe } from "./pdfSafe";

const NAVY = "#1a2b4a";
const RED = "#dc2626";
const ORANGE = "#ea580c";
const GREEN = "#16a34a";
const BLUE = "#2563eb";
const WHITE = "#FFFFFF";
const BLACK = "#111827";
const GRAY_400 = "#9ca3af";
const GRAY_500 = "#6b7280";
const GRAY_600 = "#4b5563";
const GRAY_200 = "#e5e7eb";
const GRAY_100 = "#f3f4f6";

const s = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 10,
    color: BLACK,
    paddingTop: 40,
    paddingBottom: 60,
    paddingHorizontal: 40,
    backgroundColor: WHITE,
  },
  headerBar: {
    backgroundColor: NAVY,
    padding: 16,
    marginBottom: 2,
    marginHorizontal: -40,
    marginTop: -40,
    paddingHorizontal: 40,
  },
  headerTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 14,
    color: WHITE,
    letterSpacing: 0.5,
  },
  accentLine: {
    height: 2,
    backgroundColor: NAVY,
    marginHorizontal: -40,
    opacity: 0.3,
  },
  headerMeta: {
    backgroundColor: GRAY_100,
    paddingVertical: 10,
    paddingHorizontal: 40,
    marginHorizontal: -40,
    marginBottom: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  headerMetaText: {
    fontSize: 9,
    color: GRAY_500,
  },
  headerMetaBold: {
    fontSize: 9,
    color: BLACK,
    fontFamily: "Helvetica-Bold",
  },
  sectionTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 12,
    color: BLACK,
    marginBottom: 8,
    marginTop: 4,
  },
  statsRow: {
    flexDirection: "row",
    marginBottom: 16,
  },
  statBox: {
    flex: 1,
    padding: 10,
    borderRadius: 4,
    alignItems: "center",
    borderWidth: 1,
    marginRight: 6,
  },
  statBoxLast: {
    flex: 1,
    padding: 10,
    borderRadius: 4,
    alignItems: "center",
    borderWidth: 1,
    marginRight: 0,
  },
  statValue: {
    fontSize: 18,
    fontFamily: "Helvetica-Bold",
  },
  statLabel: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 3,
    color: GRAY_500,
  },
  divider: {
    height: 1,
    backgroundColor: GRAY_200,
    marginVertical: 10,
  },
  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
    marginTop: 8,
  },
  chartTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: BLACK,
  },
  chartBadge: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 3,
    textTransform: "uppercase",
  },
  clearBadge: {
    backgroundColor: "#f0fdf4",
    color: GREEN,
  },
  correctionBadge: {
    backgroundColor: "#fef2f2",
    color: RED,
  },
  tpBadge: {
    backgroundColor: "#fff7ed",
    color: ORANGE,
  },
  unknownBadge: {
    backgroundColor: GRAY_100,
    color: GRAY_600,
  },
  unknownText: {
    fontSize: 9,
    color: GRAY_600,
    marginBottom: 4,
  },
  clearText: {
    fontSize: 9,
    color: GREEN,
    marginBottom: 4,
  },
  correctionItem: {
    borderLeftWidth: 3,
    borderLeftColor: RED,
    backgroundColor: "#fef2f2",
    padding: 8,
    marginBottom: 4,
    borderRadius: 2,
  },
  correctionNm: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: RED,
    marginBottom: 3,
  },
  correctionExcerpt: {
    fontSize: 8,
    color: GRAY_600,
    lineHeight: 1.4,
  },
  tpItem: {
    borderLeftWidth: 3,
    borderLeftColor: ORANGE,
    backgroundColor: "#fff7ed",
    padding: 8,
    marginBottom: 4,
    borderRadius: 2,
  },
  tpInForceItem: {
    borderLeftWidth: 3,
    borderLeftColor: BLUE,
    backgroundColor: "#eff6ff",
    padding: 8,
    marginBottom: 4,
    borderRadius: 2,
  },
  tpNm: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: BLACK,
    marginBottom: 2,
  },
  tpDetail: {
    fontSize: 8,
    color: GRAY_600,
    lineHeight: 1.3,
  },
  subSectionTitle: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 6,
    marginBottom: 4,
  },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 40,
    right: 40,
  },
  footerLine: {
    height: 1,
    backgroundColor: GRAY_200,
    marginBottom: 6,
  },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  footerText: {
    fontSize: 7,
    color: GRAY_400,
  },
  footerPage: {
    fontSize: 7,
    color: GRAY_400,
  },
});

function getStatColor(color) {
  const map = {
    green: { bg: "#f0fdf4", border: "#bbf7d0", text: GREEN },
    red: { bg: "#fef2f2", border: "#fecaca", text: RED },
    orange: { bg: "#fff7ed", border: "#fed7aa", text: ORANGE },
    blue: { bg: "#eff6ff", border: "#bfdbfe", text: BLUE },
    neutral: { bg: GRAY_100, border: GRAY_200, text: BLACK },
  };
  return map[color] || map.neutral;
}

function StatBoxPDF({ value, label, color, last }) {
  const c = getStatColor(color);
  return (
    <View style={[last ? s.statBoxLast : s.statBox, { backgroundColor: c.bg, borderColor: c.border }]}>
      <Text style={[s.statValue, { color: c.text }]}>{String(value)}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

// Text with depths set as printed (11₂) and only characters the font has
function T({ children, style }) {
  return (
    <Text style={style}>
      {subscriptRuns(children).map((run, i) =>
        run.sub ? (
          <Text key={i} style={{ fontSize: 6, verticalAlign: "sub" }}>{run.text}</Text>
        ) : (
          run.text
        )
      )}
    </Text>
  );
}

function NoticeBody({ item }) {
  const { source, sections } = correctionView(item);
  return (
    <>
      {source ? (
        <T style={{ fontSize: 7, color: GRAY_500, marginBottom: 3 }}>{`Source: ${source}`}</T>
      ) : null}
      {sections.map((section, j) => (
        <View key={j} style={{ marginTop: j > 0 ? 4 : 2 }}>
          {section.chart ? (
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 2 }} minPresenceAhead={20}>
              <Text style={{ fontSize: 8, fontFamily: "Helvetica-Bold", color: BLACK }}>
                Chart {section.chart}
              </Text>
              {section.panel ? (
                <T style={{ fontSize: 7, color: GRAY_500, marginLeft: 4 }}>{section.panel}</T>
              ) : null}
              {section.previousUpdate || section.datum ? (
                <T style={{ fontSize: 6, color: GRAY_500, marginLeft: 6 }}>
                  {[section.previousUpdate && `Prev: ${section.previousUpdate}`, section.datum]
                    .filter(Boolean)
                    .join("  ·  ")}
                </T>
              ) : null}
            </View>
          ) : null}
          {section.text ? <T style={s.correctionExcerpt}>{section.text}</T> : null}
        </View>
      ))}
    </>
  );
}

function TPDetails({ tp }) {
  const list = tp.allCharts || (Array.isArray(tp.charts) ? tp.charts.join(", ") : tp.charts);
  return (
    <>
      {tp.subject ? (
        <T style={s.tpDetail}>{`Subject: ${tp.subject}`}</T>
      ) : null}
      <T style={s.tpDetail}>{`Charts: ${list}`}</T>
    </>
  );
}

// Anything taller than a page is cut off if it isn't allowed to break, so only
// items that are certain to be short are kept in one piece.
const KEEP_TOGETHER_LINES = 25;
function isShort(item) {
  const text = [item.intro, ...(item.sections || []).map((x) => x.text), item.excerpt].join("\n");
  return text.split("\n").length <= KEEP_TOGETHER_LINES && text.length < 2500;
}

function ChartSection({ chart, name, corrections, tpNotices, tpInForce, complete }) {
  const hasFindings = corrections.length > 0 || tpNotices.length > 0 || tpInForce.length > 0;

  let badgeText = complete ? "CLEAR" : "NOT CONFIRMED";
  let badgeStyle = complete ? s.clearBadge : s.unknownBadge;
  if (corrections.length > 0) {
    badgeText = `${corrections.length} CORRECTION${corrections.length > 1 ? "S" : ""}`;
    badgeStyle = s.correctionBadge;
  } else if (tpNotices.length > 0 || tpInForce.length > 0) {
    badgeText = `${tpNotices.length + tpInForce.length} T&P`;
    badgeStyle = s.tpBadge;
  }

  return (
    <View>
      <View style={s.chartHeader} wrap={false} minPresenceAhead={50}>
        <T style={s.chartTitle}>{`Chart ${chart}${name ? `  ${name}` : ""}`}</T>
        <Text style={[s.chartBadge, badgeStyle]}>{badgeText}</Text>
      </View>

      {!hasFindings && (
        <Text style={complete ? s.clearText : s.unknownText}>
          {complete
            ? "No corrections or T&P notices for this chart."
            : "Nothing found, but the bulletin was not read in full. Check this chart by hand."}
        </Text>
      )}

      {corrections.map((corr, i) => {
        const blocks = blocksOf(corr);
        return (
          <View key={`corr-${i}`} style={s.correctionItem} wrap={!isShort(corr)}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }} minPresenceAhead={30}>
              <Text style={s.correctionNm}>NM {corr.nmNumber}</Text>
              {blocks.length > 0 && (
                <Text style={{ fontSize: 7, color: RED, fontFamily: "Helvetica-Bold" }}>
                  {blocks.length === 1 ? "Block to paste" : `${blocks.length} blocks to paste`}
                </Text>
              )}
            </View>
            {correctionView(corr).subject ? (
              <T style={{ fontSize: 8, fontFamily: "Helvetica-Bold", color: GRAY_600, marginBottom: 1 }}>
                {correctionView(corr).subject}
              </T>
            ) : null}
            {corr.unconfirmed && (
              <Text style={{ fontSize: 8, color: ORANGE, marginBottom: 2 }}>
                Instructions could not be read automatically. Check this notice in the bulletin.
              </Text>
            )}
            <NoticeBody item={corr} />
          </View>
        );
      })}

      {tpNotices.length > 0 && (
        <View>
          <Text style={[s.subSectionTitle, { color: ORANGE }]} minPresenceAhead={30}>
            New T&amp;P Notices This Week
          </Text>
          {tpNotices.map((tp, i) => (
            <View key={`tp-${i}`} style={s.tpItem} wrap={!isShort(tp)}>
              <Text style={s.tpNm} minPresenceAhead={20}>{tp.nmNumber}</Text>
              <TPDetails tp={tp} />
              {tp.intro ? <NoticeBody item={tp} /> : null}
            </View>
          ))}
        </View>
      )}

      {tpInForce.length > 0 && (
        <View>
          <Text style={[s.subSectionTitle, { color: BLUE }]} minPresenceAhead={30}>
            T&amp;P Notices In Force ({tpInForce.length})
          </Text>
          {tpInForce.map((tp, i) => (
            <View key={`tpif-${i}`} style={s.tpInForceItem} wrap={false}>
              <Text style={s.tpNm}>{tp.nmNumber}</Text>
              <TPDetails tp={tp} />
            </View>
          ))}
        </View>
      )}

      <View style={s.divider} />
    </View>
  );
}

export function NtMReport({ result, userName, generatedAt }) {
  const {
    weekInfo,
    totalCorrections,
    totalTP,
    totalTPInForce,
    charts,
    checkedAt,
    weeklyNtmFile,
    sourceUrl,
  } = result;
  const complete = isComplete(result);
  const warnings = result.failures || [];

  const checkDate = new Date(checkedAt).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const genDate = new Date(generatedAt).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <Document>
      <Page size="A4" style={s.page}>
        <View style={s.headerBar}>
          <Text style={s.headerTitle}>
            WEEKLY NtM CHART CORRECTION REPORT
          </Text>
        </View>

        <View style={s.accentLine} />

        <View style={s.headerMeta}>
          <View>
            <Text style={s.headerMetaBold}>
              Week {String(weekInfo.week).padStart(2, "0")}/{weekInfo.year}
            </Text>
            <Text style={s.headerMetaText}>
              Source: {result.sectionIIFile || weeklyNtmFile || "unknown"}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.headerMetaBold}>
              {pdfSafe([result.vesselName, userName].filter(Boolean).join(" · "))}
            </Text>
            <Text style={s.headerMetaText}>
              Checked: {checkDate}
            </Text>
          </View>
        </View>

        <Text style={s.sectionTitle}>Summary</Text>

        <View style={s.statsRow}>
          <StatBoxPDF
            value={totalCorrections}
            label="Corrections"
            color={totalCorrections > 0 ? "red" : complete ? "green" : "neutral"}
          />
          <StatBoxPDF
            value={totalTP}
            label="New T&P"
            color={totalTP > 0 ? "orange" : complete ? "green" : "neutral"}
          />
          <StatBoxPDF
            value={totalTPInForce || 0}
            label="T&P In Force"
            color={totalTPInForce > 0 ? "blue" : result.tpInForceWeek ? "green" : "neutral"}
          />
          <StatBoxPDF
            value={charts.length}
            label="Charts"
            color="neutral"
            last
          />
        </View>

        {result.noticesRead?.expected ? (
          <Text style={{ fontSize: 8, color: GRAY_500, marginBottom: 6 }}>
            {result.noticesRead.found} of {result.noticesRead.expected} notices in this bulletin read
          </Text>
        ) : null}
        {warnings.length > 0 && (
          <View style={{ borderWidth: 1, borderColor: ORANGE, borderRadius: 3, padding: 8, marginBottom: 6 }}>
            <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", color: ORANGE, marginBottom: 2 }}>
              {complete ? "Check these by hand" : "CHECK INCOMPLETE - do not treat these charts as clear"}
            </Text>
            {warnings.map((w, i) => (
              <T key={i} style={{ fontSize: 8, color: GRAY_600 }}>{`- ${w}`}</T>
            ))}
          </View>
        )}

        <View style={s.divider} />

        <Text style={s.sectionTitle}>Chart-by-Chart Results</Text>

        {charts.map((chart) => (
          <ChartSection
            key={chart}
            chart={chart}
            name={result.chartNames?.[chart]}
            complete={complete}
            corrections={result.corrections?.[chart] || []}
            tpNotices={result.tpNotices?.[chart] || []}
            tpInForce={result.tpInForce?.[chart] || []}
          />
        ))}

        <View style={s.footer} fixed>
          <View style={s.footerLine} />
          <View style={s.footerRow}>
            <View>
              <Text style={s.footerText}>
                Source: {sourceUrl ? sourceUrl.replace("https://", "") : "msi.admiralty.co.uk/NoticesToMariners/Weekly"}
              </Text>
              <Text style={s.footerText}>
                Crown Copyright applies to all Admiralty NtM content.
              </Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={s.footerText}>
                Generated: {genDate}
              </Text>
              <Text
                style={s.footerPage}
                render={({ pageNumber, totalPages }) =>
                  `Page ${pageNumber} of ${totalPages}`
                }
              />
            </View>
          </View>
        </View>
      </Page>
    </Document>
  );
}
