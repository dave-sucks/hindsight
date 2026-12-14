"use client";

/**
 * AskQuestionRenderer: draws an ask_question tool call with shadcn's
 * Questionnaire (components/ui/questionnaire.tsx), as shadcn draws it: the
 * question, its choices, a typed answer, and the buttons under them. No box
 * around it: it sits in the agent's message like its prose (the owner, Dec 11,
 * 2026).
 *
 * The tool emits one of two shapes (lib/agent/tools/ask-question.ts):
 *  - one question: `{ id, title, description?, options, selectionMode }`
 *  - several: `{ id, steps: [{ id, title, description?, options, selectionMode }] }`
 * Both become a list of questions here; several show "Question N of M".
 *
 * Every question also takes a typed answer. On submit the answers go back
 * as one user message (one question: the answer; several: "Question answer"
 * per line), and the questions turn into a receipt of what was sent.
 *
 * A payload that doesn't parse falls back to the tool's summary line.
 */

import { useId, useMemo, useState, type FormEvent } from "react";
import { useThreadRuntime } from "@assistant-ui/react";
import { z } from "zod";
import type { ToolResult } from "@/lib/agent/tool-result";
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire";

interface Props {
  toolName: string;
  result: Extract<ToolResult, { ok: true }>;
  loading: boolean;
}

const optionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().optional(),
});

const questionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional(),
  options: z.array(optionSchema).min(1),
  selectionMode: z.enum(["single", "multi"]).optional(),
});

const payloadSchema = z.union([
  z.object({ steps: z.array(questionSchema).min(1) }),
  questionSchema.omit({ id: true }),
]);

type Question = z.infer<typeof questionSchema>;

/** The tool's data as a list of questions, or null when it doesn't parse. */
function toQuestions(data: unknown): Question[] | null {
  const parsed = payloadSchema.safeParse(data);
  if (!parsed.success) return null;
  if ("steps" in parsed.data) return parsed.data.steps;
  return [{ ...parsed.data, id: "answer" }];
}

interface Answer {
  question: string;
  value: string;
}

export function AskQuestionRenderer({ result }: Props) {
  const threadRuntime = useThreadRuntime();
  const [answers, setAnswers] = useState<Answer[] | null>(null);
  const questions = useMemo(() => toQuestions(result.data), [result.data]);

  if (!questions) {
    return <p className="text-sm text-muted-foreground">{result.summary}</p>;
  }

  if (answers) {
    return (
      <dl className="my-4 grid max-w-lg gap-3 text-sm">
        {answers.map((a) => (
          <div key={a.question} className="grid gap-0.5">
            <dt className="text-muted-foreground">{a.question}</dt>
            <dd className="font-medium">{a.value}</dd>
          </div>
        ))}
      </dl>
    );
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const picked: Answer[] = [];
    for (const q of questions) {
      const labels = form
        .getAll(q.id)
        .map((v) => String(v).trim())
        .filter((v) => v.length > 0)
        // A choice submits its option id; anything else is a typed answer.
        .map((v) => q.options.find((o) => o.id === v)?.label ?? v);
      if (labels.length > 0) {
        picked.push({ question: q.title, value: labels.join(", ") });
      }
    }
    if (picked.length === 0) return;
    setAnswers(picked);
    const text =
      questions.length === 1
        ? picked[0].value
        : picked.map((a) => `${a.question} ${a.value}`).join("\n");
    threadRuntime.append({
      role: "user",
      content: [{ type: "text", text }],
    });
  };

  return (
    <div className="my-4 max-w-lg">
      <Questionnaire
        items={questions.map((q) => ({
          name: q.id,
          required: true,
          choices: q.options.map((o) => ({ value: o.id })),
        }))}
        shortcuts="letters"
        onSubmit={handleSubmit}
      >
        {questions.map((q) => (
          <QuestionItem key={q.id} question={q} showProgress={questions.length > 1} />
        ))}
        <QuestionnaireActions>
          <QuestionnairePrevious />
          <QuestionnaireNext />
          <QuestionnaireSubmit>Send</QuestionnaireSubmit>
        </QuestionnaireActions>
      </Questionnaire>
    </div>
  );
}

function QuestionItem({
  question,
  showProgress,
}: {
  question: Question;
  showProgress: boolean;
}) {
  const titleId = useId();
  return (
    <QuestionnaireItem
      aria-labelledby={titleId}
      name={question.id}
      required
      multiple={question.selectionMode === "multi"}
    >
      {showProgress ? <QuestionnaireProgress /> : null}
      <QuestionnaireTitle id={titleId}>{question.title}</QuestionnaireTitle>
      {question.description || question.selectionMode === "multi" ? (
        <QuestionnaireDescription>
          {question.description ?? "Pick all that apply."}
        </QuestionnaireDescription>
      ) : null}
      <QuestionnaireChoices>
        {question.options.map((o) => (
          <QuestionnaireChoice key={o.id} value={o.id}>
            <span className="font-medium">{o.label}</span>
            {o.description ? (
              <QuestionnaireChoiceDescription>{o.description}</QuestionnaireChoiceDescription>
            ) : null}
          </QuestionnaireChoice>
        ))}
        <QuestionnaireInput aria-label="Your own answer" placeholder="Or type your own answer…" />
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>
  );
}
