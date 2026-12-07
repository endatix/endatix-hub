import { PanelModel, QuestionPanelDynamicModel } from "survey-core";
import { Text, View, StyleSheet } from "@react-pdf/renderer";
import PdfAnswerViewer, { VIEWER_STYLES } from "../pdf-answer-viewer";
import { pdfPlainText } from "@/lib/utils/pdf-plain-text";
import { StartGridTogether } from "./pdf-matrix-table";

interface PanelDynamicAnswerProps {
  question: QuestionPanelDynamicModel;
}

const styles = StyleSheet.create({
  panelContainer: {
    marginBottom: 12,
    borderTopWidth: 1,
    borderTopColor: "#e0e0e0",
    paddingTop: 8,
  },
  panelTitle: {
    fontSize: 12,
    fontFamily: "Roboto-Bold",
    marginBottom: 8,
  },
  noPanelsText: {
    fontFamily: "Roboto",
    fontSize: 12,
  },
});

// The title and the first panel's opening lines start on the same page.
const TITLE_PRESENCE_AHEAD = 72;

const PanelDynamicTitle = ({ question }: PanelDynamicAnswerProps) => (
  <Text style={VIEWER_STYLES.questionLabel}>
    {pdfPlainText(question.processedTitle ?? question.title)}:
  </Text>
);

const PdfPanelDynamicAnswer = ({ question }: PanelDynamicAnswerProps) => {
  const panels: PanelModel[] = question.panels;
  if (!panels || panels.length === 0) {
    return (
      <View style={VIEWER_STYLES.answerContainer}>
        <PanelDynamicTitle question={question} />
        <Text style={styles.noPanelsText}>There are no panels filled</Text>
      </View>
    );
  }

  return (
    <View>
      <StartGridTogether presence={TITLE_PRESENCE_AHEAD} />
      <PanelDynamicTitle question={question} />
      {panels.map((panel, index) => (
        <Panel
          key={panel.id}
          panel={panel}
          index={index}
          showTitle={panels.length > 1}
        />
      ))}
    </View>
  );
};

const Panel = ({
  panel,
  index,
  showTitle,
}: {
  panel: PanelModel;
  index: number;
  showTitle: boolean;
}) => {
  const panelTitle = pdfPlainText(panel.processedTitle) || `Panel ${index + 1}`;
  return (
    <View style={styles.panelContainer}>
      {showTitle && <Text style={styles.panelTitle}>{panelTitle}</Text>}
      {panel.getQuestions(false).map((q) => (
        <PdfAnswerViewer key={q.id} forQuestion={q} hideTitle />
      ))}
    </View>
  );
};

export default PdfPanelDynamicAnswer;
