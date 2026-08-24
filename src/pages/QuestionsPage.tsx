import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronLeft,
  ChevronRight,
  Download,
  Image,
  Italic,
  Link2,
  List,
  Plus,
  Sigma,
  Square,
  Trash2,
  Underline
} from "lucide-react";
import type { ChangeEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { getApiErrorMessage } from "../api/client";
import { useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { mapApiTest } from "../services/apiTypes";
import { questionToBulkPayload, questionsService } from "../services/questions.service";
import { subjectsService } from "../services/subjects.service";
import { testsService } from "../services/tests.service";
import { Difficulty, Question, Test } from "../types";
import { Button, DetailSkeleton, EmptyState, FormSkeleton, Input, Select, TestSummaryCard } from "../ui/components";
import { useRailStore } from "../store/railStore";

const schema = z.object({
  text: z.string().min(8, "Question text is required."),
  optionA: z.string().min(1, "Option 1 is required."),
  optionB: z.string().min(1, "Option 2 is required."),
  optionC: z.string().min(1, "Option 3 is required."),
  optionD: z.string().min(1, "Option 4 is required."),
  correctOption: z.coerce.number().min(0, "Select the correct answer.").max(3, "Select the correct answer."),
  explanation: z.string().min(4, "Add a short explanation."),
  difficulty: z.enum(["Easy", "Medium", "Difficult"]),
  topic: z.string().min(1, "Select topic."),
  subTopic: z.string().min(1, "Select sub-topic."),
  mediaUrl: z.string().url("Enter a valid URL.").optional().or(z.literal(""))
}).superRefine((values, context) => {
  const options = [values.optionA, values.optionB, values.optionC, values.optionD].map((option) => option.trim().toLowerCase());
  options.forEach((option, index) => {
    if (option && options.indexOf(option) !== index) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Options must be unique.",
        path: [["optionA", "optionB", "optionC", "optionD"][index]]
      });
    }
  });
});

type QuestionValues = z.infer<typeof schema>;

const defaults: QuestionValues = {
  text: "",
  optionA: "",
  optionB: "",
  optionC: "",
  optionD: "",
  correctOption: -1,
  explanation: "",
  difficulty: "Easy",
  topic: "",
  subTopic: "",
  mediaUrl: ""
};

const parseCsv = (content: string) => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    const nextCharacter = content[index + 1];

    if (character === "\"" && inQuotes && nextCharacter === "\"") {
      cell += "\"";
      index += 1;
      continue;
    }

    if (character === "\"") {
      inQuotes = !inQuotes;
      continue;
    }

    if (character === "," && !inQuotes) {
      row.push(cell.trim());
      cell = "";
      continue;
    }

    if ((character === "\n" || character === "\r") && !inQuotes) {
      if (character === "\r" && nextCharacter === "\n") index += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    cell += character;
  }

  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
};

const normalizeHeader = (value: string) => value.trim().toLowerCase().replace(/[\s_-]+/g, "");

const pickCsvValue = (row: Record<string, string>, keys: string[]) => {
  for (const key of keys) {
    const value = row[normalizeHeader(key)];
    if (value) return value;
  }
  return "";
};

const normalizeDifficulty = (value: string): Difficulty => {
  const normalized = value.trim().toLowerCase();
  if (normalized === "medium") return "Medium";
  if (normalized === "hard" || normalized === "difficult") return "Difficult";
  return "Easy";
};

const normalizeCorrectOption = (value: string) => {
  const normalized = value.trim().toLowerCase().replace(/\s/g, "");
  if (["2", "b", "option2", "optionb"].includes(normalized)) return 1;
  if (["3", "c", "option3", "optionc"].includes(normalized)) return 2;
  if (["4", "d", "option4", "optiond"].includes(normalized)) return 3;
  return 0;
};

export const QuestionsPage = () => {
  const { testId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [test, setTest] = useState<Test | undefined>();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [editing, setEditing] = useState<Question | null>(null);
  const [listError, setListError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingQuestions, setIsSavingQuestions] = useState(false);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState(false);
  const [editedQuestionIds, setEditedQuestionIds] = useState<Set<string>>(() => new Set());
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const savedQuestionSignature = useRef("");
  const saveInFlightRef = useRef(false);
  const deleteInFlightRef = useRef(false);
  const localSubmitInFlightRef = useRef(false);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const railSet = useRailStore((s) => s.set);
  const railClear = useRailStore((s) => s.clear);
  const activeIndex = useRailStore((s) => s.activeIndex);
  const setActiveIndex = useRailStore((s) => s.setActiveIndex);
  const setHasUnsavedForm = useRailStore((s) => s.setHasUnsavedForm);
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    setFocus,
    formState: { errors, isDirty, isSubmitting }
  } = useForm<QuestionValues>({ resolver: zodResolver(schema), defaultValues: defaults });

  const mediaRegister = register("mediaUrl");

  useEffect(() => {
    const load = async () => {
      if (!testId) return;
      setIsLoading(true);
      setLoadError("");
      try {
        const apiTest = await testsService.get(testId);
        const questionIds = Array.isArray(apiTest.questions)
          ? apiTest.questions.map((question) => (typeof question === "string" ? question : question.id))
          : [];
        const [fetchedQuestions, subjectList] = await Promise.all([questionsService.fetchBulk(questionIds), subjectsService.list()]);
        const mappedTest = mapApiTest(apiTest, fetchedQuestions);
        const subject = subjectList.find((item) => item.id === apiTest.subject || item.name === apiTest.subject);
        setTest({ ...mappedTest, subjectId: subject?.id ?? mappedTest.subjectId });
        setQuestions(fetchedQuestions);
        setEditedQuestionIds(new Set());
        savedQuestionSignature.current = fetchedQuestions.map((question) => question.id).join("|");
        const requestedQuestion = Number(searchParams.get("question")) - 1;
        setActiveIndex(Number.isInteger(requestedQuestion) && requestedQuestion >= 0 ? requestedQuestion : null);
        railSet({ visible: true, totalQuestions: mappedTest.totalQuestions, doneCount: fetchedQuestions.length });
      } catch (error) {
        const message = getApiErrorMessage(error, "Unable to load test questions.") ?? "";
        setLoadError(message);
        toast.error(message);
      } finally {
        setIsLoading(false);
      }
    };
    void load();
    return () => { railClear(); };
  }, [railClear, railSet, reloadKey, searchParams, setActiveIndex, testId]);

  useEffect(() => {
    setHasUnsavedForm(isDirty);
  }, [isDirty, setHasUnsavedForm]);

  useEffect(() => {
    if (activeIndex === null || isLoading) return;
    const question = questions[activeIndex];
    if (!question) {
      setEditing(null);
      reset(defaults);
      return;
    }
    setEditing(question);
    reset({
      text: question.text,
      optionA: question.options[0],
      optionB: question.options[1],
      optionC: question.options[2],
      optionD: question.options[3],
      correctOption: question.correctOption,
      explanation: question.explanation,
      difficulty: question.difficulty,
      topic: question.topic,
      subTopic: question.subTopic,
      mediaUrl: question.mediaUrl ?? ""
    });
  }, [activeIndex, isLoading, questions, reset]);

  const questionSignature = useMemo(() => questions.map((question) => question.id).join("|"), [questions]);
  const hasUnsavedQuestions = questionSignature !== savedQuestionSignature.current || editedQuestionIds.size > 0;
  const { confirmNavigation, bypassNavigation } = useUnsavedChanges((isDirty || hasUnsavedQuestions) && !isSubmitting);

  if (!testId) return <Navigate to="/dashboard" replace />;
  if (isLoading) return <div className="mx-auto grid w-full min-w-0 max-w-[1160px] gap-5"><DetailSkeleton /><FormSkeleton rows={5} /></div>;
  if (!test) {
    return (
      <div className="mx-auto grid w-full min-w-0 max-w-[1160px] gap-5">
        <EmptyState
          title="Could not load test"
          description={loadError || "The selected test was not found."}
          action={<Button size="sm" onClick={() => setReloadKey((value) => value + 1)}>Retry</Button>}
        />
      </div>
    );
  }

  const refreshCount = (nextQuestions: Question[]) => {
    setQuestions(nextQuestions);
    setTest((current) => (current ? { ...current, questions: nextQuestions } : current));
    railSet({ visible: true, totalQuestions: test.totalQuestions, doneCount: nextQuestions.length });
  };

  const buildQuestionFromForm = (values: QuestionValues): Question => ({
    id: editing?.id ?? `temp-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    text: values.text,
    options: [values.optionA, values.optionB, values.optionC, values.optionD],
    correctOption: values.correctOption,
    explanation: values.explanation,
    difficulty: values.difficulty as Difficulty,
    topic: values.topic,
    subTopic: values.subTopic,
    mediaUrl: values.mediaUrl || undefined
  });

  const submitQuestion = handleSubmit(async (values) => {
    if (localSubmitInFlightRef.current) return;
    localSubmitInFlightRef.current = true;
    window.setTimeout(() => { localSubmitInFlightRef.current = false; }, 250);
    if (!editing && questions.length >= test.totalQuestions) {
      setListError(`This test is limited to ${test.totalQuestions} questions.`);
      return;
    }
    const question = buildQuestionFromForm(values);
    const nextQuestions = editing
      ? questions.map((item) => (item.id === editing.id ? question : item))
      : [...questions, question];
    if (editing && !editing.id.startsWith("temp-")) {
      setEditedQuestionIds((current) => new Set(current).add(editing.id));
    }
    refreshCount(nextQuestions);
    toast.success(editing ? "Question updated" : "Question added");
    setEditing(null);
    setActiveIndex(null);
    setListError("");
    reset(defaults);
  });

  const clearCurrentEdits = () => {
    reset(defaults);
    setEditing(null);
    setActiveIndex(null);
    setListError("");
  };

  const deleteCurrentQuestion = async () => {
    if (!editing || deleteInFlightRef.current) return;
    if (!window.confirm("Delete this question? This action cannot be undone.")) return;

    const nextQuestions = questions.filter((question) => question.id !== editing.id);
    if (editing.id.startsWith("temp-")) {
      refreshCount(nextQuestions);
      clearCurrentEdits();
      toast.success("Question deleted");
      return;
    }

    deleteInFlightRef.current = true;
    setIsDeletingQuestion(true);
    setListError("");
    let associationUpdated = false;
    try {
      const persistedIds = nextQuestions.filter((question) => !question.id.startsWith("temp-")).map((question) => question.id);
      await testsService.update(test.id, { questions: persistedIds });
      associationUpdated = true;
      await questionsService.remove(editing.id);
      savedQuestionSignature.current = persistedIds.join("|");
      setEditedQuestionIds((current) => {
        const next = new Set(current);
        next.delete(editing.id);
        return next;
      });
      refreshCount(nextQuestions);
      clearCurrentEdits();
      toast.success("Question deleted");
    } catch (error) {
      if (associationUpdated) {
        const persistedIds = nextQuestions.filter((question) => !question.id.startsWith("temp-")).map((question) => question.id);
        savedQuestionSignature.current = persistedIds.join("|");
        refreshCount(nextQuestions);
        clearCurrentEdits();
      }
      const message = associationUpdated
        ? "The question was removed from this test, but server cleanup could not be completed."
        : getApiErrorMessage(error, "Unable to delete question.");
      setListError(message);
      toast.error(message);
    } finally {
      deleteInFlightRef.current = false;
      setIsDeletingQuestion(false);
    }
  };

  const editQuestionAt = (index: number) => {
    if (isDirty && !window.confirm("You have unsaved changes. Are you sure you want to switch questions?")) return;
    setActiveIndex(index);
  };

  const applyFormat = (prefix: string, suffix = prefix, fallback = "formatted text") => {
    const current = getValues("text");
    const next = current ? `${current}\n${prefix}${fallback}${suffix}` : `${prefix}${fallback}${suffix}`;
    setValue("text", next, { shouldDirty: true, shouldValidate: true });
    setFocus("text");
  };

  const handleCsvUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const csv = await file.text();
      const [headerRow, ...dataRows] = parseCsv(csv);
      if (!headerRow || !dataRows.length) {
        toast.error("CSV file is empty.");
        return;
      }

      const headers = headerRow.map(normalizeHeader);
      const importedQuestions = dataRows
        .map((dataRow, rowIndex): Question | null => {
          const row = headers.reduce<Record<string, string>>((accumulator, header, index) => {
            accumulator[header] = dataRow[index] ?? "";
            return accumulator;
          }, {});
          const text = pickCsvValue(row, ["question", "text"]);
          const optionA = pickCsvValue(row, ["option1", "optionA", "a"]);
          const optionB = pickCsvValue(row, ["option2", "optionB", "b"]);
          const optionC = pickCsvValue(row, ["option3", "optionC", "c"]);
          const optionD = pickCsvValue(row, ["option4", "optionD", "d"]);
          const explanation = pickCsvValue(row, ["explanation", "solution", "answerExplanation"]);
          if (![text, optionA, optionB, optionC, optionD, explanation].every(Boolean)) return null;
          const mediaUrl = pickCsvValue(row, ["mediaUrl", "media_url", "image", "imageUrl"]);

          const question: Question = {
            id: `temp-csv-${Date.now()}-${rowIndex}`,
            text,
            options: [optionA, optionB, optionC, optionD],
            correctOption: normalizeCorrectOption(pickCsvValue(row, ["correctOption", "correct", "answer"])),
            explanation,
            difficulty: normalizeDifficulty(pickCsvValue(row, ["difficulty", "level"])),
            topic: pickCsvValue(row, ["topic"]) || test?.topics[0] || "",
            subTopic: pickCsvValue(row, ["subTopic", "sub_topic", "subtopic"]) || test?.subTopics[0] || ""
          };
          if (mediaUrl) question.mediaUrl = mediaUrl;
          return question;
        })
        .filter((question): question is Question => Boolean(question));

      if (!importedQuestions.length) {
        toast.error("No valid MCQ rows found in CSV.");
        return;
      }
      if (questions.length + importedQuestions.length > test.totalQuestions) {
        toast.error(`This import would exceed the ${test.totalQuestions}-question limit.`);
        return;
      }

      refreshCount([...questions, ...importedQuestions]);
      setListError("");
      toast.success(`${importedQuestions.length} question${importedQuestions.length > 1 ? "s" : ""} imported`);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Unable to import CSV."));
    }
  };

  const continueToPreview = async () => {
    if (saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    setIsSavingQuestions(true);

    try {
      const parsedForm = isDirty ? schema.safeParse(getValues()) : null;
      if (parsedForm && !parsedForm.success) {
        await handleSubmit(() => undefined)();
        return;
      }

      const currentFormQuestion = parsedForm?.success ? buildQuestionFromForm(parsedForm.data) : null;
      const finalQuestions = currentFormQuestion
        ? editing
          ? questions.map((question) => (question.id === editing.id ? currentFormQuestion : question))
          : [...questions, currentFormQuestion]
        : questions;

      if (!finalQuestions.length) {
        setListError("Add at least 1 question before continuing.");
        toast.error("Add at least 1 question");
        return;
      }
      if (finalQuestions.length > test.totalQuestions) {
        setListError(`This test is limited to ${test.totalQuestions} questions.`);
        return;
      }

      const newQuestions = finalQuestions.filter((question) => question.id.startsWith("temp-"));
      const idsToUpdate = new Set(editedQuestionIds);
      if (currentFormQuestion && editing && !editing.id.startsWith("temp-")) idsToUpdate.add(editing.id);
      const subjectId = test.subjectId;
      if (!subjectId) {
        throw new Error("Subject ID is missing for this test. Please re-save test details before adding questions.");
      }
      const changedQuestions = finalQuestions.filter((question) => idsToUpdate.has(question.id));
      await Promise.all(
        changedQuestions.map((question) => questionsService.update(question.id, questionToBulkPayload(question, test.id, subjectId)))
      );

      const payload = { questions: newQuestions.map((question) => questionToBulkPayload(question, test.id, subjectId)) };
      const createdQuestions = newQuestions.length
        ? await questionsService.bulkCreate(payload)
        : [];
      let createdIndex = 0;
      const persistedQuestions = finalQuestions.map((question) => {
        if (!question.id.startsWith("temp-")) return question;
        const createdQuestion = createdQuestions[createdIndex++];
        const createdId = createdQuestion?.id;
        if (!createdId) throw new Error("The server did not return every newly created question.");
        return { ...question, id: createdId };
      });
      if (createdQuestions.length) {
        refreshCount(persistedQuestions);
        if (currentFormQuestion && !editing) reset(defaults);
      }

      const questionIds = persistedQuestions.map((question) => question.id);
      await testsService.update(test.id, { questions: questionIds, status: "unpublished" });
      savedQuestionSignature.current = questionIds.join("|");
      setEditedQuestionIds(new Set());
      toast.success("Questions saved");
      bypassNavigation(() => navigate(`/tests/${test.id}/preview`));
    } catch (error) {
      const message = getApiErrorMessage(error, "Unable to save questions.");
      setListError(message);
      toast.error(message);
    } finally {
      saveInFlightRef.current = false;
      setIsSavingQuestions(false);
    }
  };

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-[1160px] gap-5 pb-7">
      <div className="flex items-center justify-between gap-4 max-[720px]:flex-col max-[720px]:items-stretch">
        <p className="m-0 text-base text-[#666]">Test Creation / Create Test / {test.type}</p>
        <Button size="lg" type="button" onClick={continueToPreview} isLoading={isSavingQuestions}>
          Publish
        </Button>
      </div>
      <TestSummaryCard test={test} onEdit={() => navigate(`/tests/${test.id}/edit`)} />
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[17px] font-bold">
          Question <span className="text-[#8aa4ff]">{questions.length}/{test.totalQuestions}</span>
        </h1>
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" type="submit" form="question-form" disabled={isSavingQuestions || isSubmitting || isDeletingQuestion}>
            <Plus size={16} /> MCQ
          </Button>
          <Button variant="secondary" size="sm" type="button" onClick={() => csvInputRef.current?.click()} disabled={isSavingQuestions}>
            <Download size={15} /> CSV
          </Button>
          <input ref={csvInputRef} className="sr-only" type="file" accept=".csv,text/csv" onChange={handleCsvUpload} aria-label="Upload CSV questions" />
        </div>
      </div>
      <form id="question-form" className="grid gap-6" onSubmit={submitQuestion}>
        {listError ? (
          <div className="rounded-[7px] border border-brand-danger/40 bg-[#fff8f8] px-4 py-3 text-sm font-semibold text-brand-danger" role="alert">
            {listError}
          </div>
        ) : null}
        <div className="flex items-center">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-[7px] bg-[#fff8f8] px-2 py-1 text-sm font-medium text-brand-danger transition-colors duration-200 hover:bg-[#fff0f0]"
            onClick={editing ? deleteCurrentQuestion : clearCurrentEdits}
            disabled={isDeletingQuestion || isSavingQuestions}
          >
            <Trash2 size={16} />
            {isDeletingQuestion ? "Deleting..." : editing ? "Delete Question" : "Delete All Edits"}
          </button>
        </div>

        <div className="relative grid font-medium text-brand-ink">
          <div className={`overflow-hidden rounded-[7px] border bg-white ${errors.text ? "border-[#ff7b86]" : "border-[#cbd2dc]"}`}>
            <div className="flex min-h-10 flex-wrap items-center gap-2 border-b border-[#edf0f5] px-4 py-1 text-[#8d95a6]">
              {[
                { icon: Italic, label: "Italic", onClick: () => applyFormat("_", "_") },
                { icon: Bold, label: "Bold", onClick: () => applyFormat("**", "**") },
                { icon: Underline, label: "Underline", onClick: () => applyFormat("<u>", "</u>") },
                { icon: Link2, label: "Link", onClick: () => applyFormat("[", "](https://example.com)", "link text") },
                { icon: Square, label: "Block", onClick: () => applyFormat("> ", "", "highlighted note") },
                { icon: AlignLeft, label: "Align left", onClick: () => applyFormat("", "", "left aligned text") },
                { icon: AlignCenter, label: "Align center", onClick: () => applyFormat("<center>", "</center>") },
                { icon: AlignRight, label: "Align right", onClick: () => applyFormat("<div align=\"right\">", "</div>", "right aligned text") },
                { icon: List, label: "List", onClick: () => applyFormat("- ", "", "list item") },
                { icon: Image, label: "Add image URL", onClick: () => mediaInputRef.current?.focus() },
                { icon: Sigma, label: "Formula", onClick: () => applyFormat("$", "$", "x + y = z") }
              ].map(({ icon: Icon, label, onClick }) => (
                <button
                  key={label}
                  type="button"
                  className="grid h-7 w-7 place-items-center rounded-[5px] transition-colors duration-200 hover:bg-brand-secondary hover:text-brand-secondaryText"
                  aria-label={label}
                  onClick={onClick}
                >
                  <Icon size={15} />
                </button>
              ))}
            </div>
            <div className="relative">
              <textarea
                className="min-h-[170px] w-full resize-y border-0 bg-white p-4 pr-12 text-brand-ink outline-none placeholder:text-[#c8ced8]"
                placeholder="Type here"
                {...register("text")}
              />
              <button
                type="button"
                className="absolute right-4 top-4 text-[#c8ced8] transition-colors duration-200 hover:text-brand-danger"
                aria-label="Clear question text"
                onClick={() => setValue("text", "", { shouldDirty: true, shouldValidate: true })}
              >
                <Trash2 size={18} />
              </button>
            </div>
          </div>
          {errors.text ? <small className="text-xs font-semibold text-[#e44855]">{errors.text.message}</small> : null}
        </div>

        <h2 className="m-0 text-base font-semibold text-brand-ink">Type the options below</h2>
        <div className="grid gap-4">
          {[0, 1, 2, 3].map((index) => {
            const key = ["optionA", "optionB", "optionC", "optionD"][index] as keyof QuestionValues;
            return (
              <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1" key={key}>
                <input type="radio" value={index} aria-label={`Mark option ${index + 1} as correct`} {...register("correctOption")} />
                <span className="relative flex-1">
                  <input
                    className="min-h-12 w-full rounded-[7px] border border-[#cbd2dc] bg-white px-4 pr-12 text-brand-ink outline-none placeholder:text-[#c8ced8] focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20"
                    placeholder="Type Option here"
                    {...register(key)}
                  />
                  <button
                    type="button"
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[#c8ced8] transition-colors duration-200 hover:text-brand-danger"
                    aria-label={`Clear option ${index + 1}`}
                    onClick={() => setValue(key, "", { shouldDirty: true, shouldValidate: true })}
                  >
                    <Trash2 size={18} />
                  </button>
                </span>
                {errors[key] ? <small className="col-start-2 text-xs font-semibold text-[#e44855]">{errors[key]?.message}</small> : null}
              </div>
            );
          })}
          {errors.correctOption ? <small className="ml-8 text-xs font-semibold text-[#e44855]">{errors.correctOption.message}</small> : null}
        </div>
        <label className="relative grid gap-3 font-medium text-brand-ink">
          <span>Add Solution</span>
          <span className="relative">
            <textarea
              className={`min-h-40 w-full resize-y rounded-[7px] border bg-white p-4 pr-12 text-brand-ink outline-none placeholder:text-[#c8ced8] focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20 ${errors.explanation ? "border-[#ff7b86]" : "border-[#cbd2dc]"}`}
              placeholder="Type here"
              {...register("explanation")}
            />
            <button
              type="button"
              className="absolute right-4 top-4 text-[#c8ced8] transition-colors duration-200 hover:text-brand-danger"
              aria-label="Clear solution"
              onClick={() => setValue("explanation", "", { shouldDirty: true, shouldValidate: true })}
            >
              <Trash2 size={18} />
            </button>
          </span>
          {errors.explanation ? <small className="text-xs font-semibold text-[#e44855]">{errors.explanation.message}</small> : null}
        </label>

        <div className="flex items-center justify-center gap-24" aria-label="Question navigation">
          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-[7px] text-[#9aa3b2] transition-colors hover:bg-brand-secondary hover:text-brand-blue disabled:cursor-not-allowed disabled:opacity-35"
            aria-label="Previous question"
            disabled={!editing || questions.findIndex((question) => question.id === editing.id) <= 0}
            onClick={() => editQuestionAt(questions.findIndex((question) => question.id === editing?.id) - 1)}
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-[7px] text-[#9aa3b2] transition-colors hover:bg-brand-secondary hover:text-brand-blue disabled:cursor-not-allowed disabled:opacity-35"
            aria-label="Next question"
            disabled={!editing || questions.findIndex((question) => question.id === editing.id) >= questions.length - 1}
            onClick={() => editQuestionAt(questions.findIndex((question) => question.id === editing?.id) + 1)}
          >
            <ChevronRight size={20} />
          </button>
        </div>

        <h2 className="m-0 text-base font-semibold text-brand-ink">Question settings</h2>
        <div className="grid grid-cols-1 gap-y-6">
          <Select label="Level of Difficulty" options={["Easy", "Medium", "Difficult"]} error={errors.difficulty?.message} {...register("difficulty")} />
          <Select label="Topic" options={test.topics} error={errors.topic?.message} {...register("topic")} />
          <Select label="Sub-topic" options={test.subTopics} error={errors.subTopic?.message} {...register("subTopic")} />
          <Input
            label="Question Image URL"
            placeholder="https://example.com/question-image.png"
            error={errors.mediaUrl?.message}
            {...mediaRegister}
            ref={(element) => {
              mediaRegister.ref(element);
              mediaInputRef.current = element;
            }}
          />
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-5 max-[720px]:flex-col max-[720px]:items-stretch">
          <Button variant="danger" size="lg" type="button" onClick={() => confirmNavigation(() => navigate("/dashboard"))} disabled={isSavingQuestions}>
            Exit Test Creation
          </Button>
          <div className="flex gap-4 max-[720px]:flex-col">
            <Button size="lg" type="button" onClick={continueToPreview} isLoading={isSavingQuestions}>
              Next
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
};
