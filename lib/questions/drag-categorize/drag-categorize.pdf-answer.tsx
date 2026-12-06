/* eslint-disable jsx-a11y/alt-text */
import { Image, StyleSheet, Text, View } from "@react-pdf/renderer";
import React from "react";
import type { Question } from "survey-core";
import {
  itemLabel,
  pdfLabelText,
  resolveAnswerZones,
  zoneLabel,
  type AnswerItemDisplay,
  type AnswerZoneDisplay,
  type DragCategorizeLabel,
} from "./utils";

interface PdfDragCategorizeAnswerProps {
  question: Question;
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "column",
    gap: 6,
    marginBottom: 4,
  },
  zone: {
    flexDirection: "column",
    gap: 2,
  },
  zoneTitle: {
    fontFamily: "Roboto-Bold",
    fontSize: 10,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    fontSize: 10,
    marginLeft: 8,
  },
  itemImage: {
    width: 24,
    height: 24,
    objectFit: "contain",
  },
  empty: {
    fontSize: 10,
    marginLeft: 8,
  },
});

/**
 * PDF rendering of a drag-categorize answer: each zone followed by the
 * items placed in it. Reads the raw question shape so it does not depend
 * on the question class being registered in the export process.
 *
 * Zone and item resolution, and the label rule, are shared with the
 * submission viewer so the two cannot disagree about what an answer looks
 * like: an image alone reads as its alt text, and a respondent's value that is
 * only markup prints as typed.
 */
export const PdfDragCategorizeAnswer = ({
  question,
}: PdfDragCategorizeAnswerProps): React.ReactElement => {
  const zones = resolveAnswerZones(question);
  const print: PrintLabel = (label) =>
    pdfLabelText(label, question.survey ?? null);

  if (zones.length === 0) {
    return <Text style={styles.empty}>No answer</Text>;
  }

  return (
    <View style={styles.container}>
      {zones.map((zone) => zoneBlock(zone, print))}
    </View>
  );
};

type PrintLabel = (label: DragCategorizeLabel) => string;

// Plain functions rather than components, so the element tree stays readable
// without rendering (see the PDF answer tests).
function zoneBlock(zone: AnswerZoneDisplay, print: PrintLabel) {
  return (
    <View key={zone.value} style={styles.zone} wrap={false}>
      <Text style={styles.zoneTitle}>{print(zoneLabel(zone))}</Text>
      {zone.items.length === 0 ? (
        <Text style={styles.empty}>No items</Text>
      ) : (
        zone.items.map((item) => itemRow(item, print(itemLabel(item))))
      )}
    </View>
  );
}

function itemRow(item: AnswerItemDisplay, caption: string) {
  return (
    <View key={item.value} style={styles.item}>
      {item.imageUrl && <Image src={item.imageUrl} style={styles.itemImage} />}
      {caption !== "" && <Text>{caption}</Text>}
    </View>
  );
}

export default PdfDragCategorizeAnswer;
