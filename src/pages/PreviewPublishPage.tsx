import { CheckCircle2, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { getApiErrorMessage } from "../api/client";
import { TestPayload, mapApiTest } from "../services/apiTypes";
import { questionsService } from "../services/questions.service";
import { testsService } from "../services/tests.service";
import { Test } from "../types";
import { Button, Card, DateInput, DetailSkeleton, EmptyState, IconButton, RadioOption, SegmentedControl, TestSummaryCard, TimeSelect } from "../ui/components";
import { useRailStore } from "../store/railStore";

const parseDateTime = (date: string, time: string) => {
  const match = /^(\d{1,2}):(\d{2})\s(AM|PM)$/.exec(time);
  if (!date || !match) return null;
  const [year, month, day] = date.split("-").map(Number);
  let hour = Number(match[1]) % 12;
  if (match[3] === "PM") hour += 12;
  const value = new Date(year, month - 1, day, hour, Number(match[2]));
  return Number.isNaN(value.getTime()) ? null : value;
};

const getPresetExpiry = (start: Date, duration: string) => {
  const expiry = new Date(start);
  const days = { "1 week": 7, "2 weeks": 14, "3 weeks": 21 }[duration];
  if (days) expiry.setDate(expiry.getDate() + days);
  if (duration === "1 month") expiry.setMonth(expiry.getMonth() + 1);
  return expiry;
};

export const PreviewPublishPage = () => {
  const { testId } = useParams();
  const navigate = useNavigate();
  const [test, setTest] = useState<Test | undefined>();
  const [mode, setMode] = useState<"now" | "schedule">("now");
  const [liveUntil, setLiveUntil] = useState("always available");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("");
  const [endDate, setEndDate] = useState("");
  const [endTime, setEndTime] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const publishInFlightRef = useRef(false);
  const railSet = useRailStore((s) => s.set);
  const railClear = useRailStore((s) => s.clear);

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
        const questions = await questionsService.fetchBulk(questionIds);
        const mapped = mapApiTest(apiTest, questions);
        setTest(mapped);
        railSet({ visible: true, totalQuestions: mapped.totalQuestions, doneCount: questions.length });
      } catch (error) {
        const message = getApiErrorMessage(error, "Unable to load preview.") ?? "";
        setLoadError(message);
        toast.error(message);
      } finally {
        setIsLoading(false);
      }
    };
    void load();
    return () => { railClear(); };
  }, [railClear, railSet, reloadKey, testId]);

  if (!testId) return <Navigate to="/dashboard" replace />;
  if (isLoading) return <div className="mx-auto grid w-full min-w-0 max-w-[1160px] gap-5"><DetailSkeleton /><DetailSkeleton /></div>;
  if (!test) {
    return (
      <div className="mx-auto grid w-full min-w-0 max-w-[1160px] gap-5">
        <EmptyState
          title="Could not load preview"
          description={loadError || "The selected test was not found."}
          action={<Button size="sm" onClick={() => setReloadKey((value) => value + 1)}>Retry</Button>}
        />
      </div>
    );
  }

  const publish = async () => {
    if (publishInFlightRef.current) return;
    setPublishError("");

    const start = mode === "schedule" ? parseDateTime(scheduleDate, scheduleTime) : new Date();
    if (!start) {
      setPublishError("Select a valid publish date and time.");
      return;
    }
    if (mode === "schedule" && start.getTime() <= Date.now()) {
      setPublishError("Scheduled publish time must be in the future.");
      return;
    }

    let expiry: Date | null = null;
    if (liveUntil === "custom duration") {
      expiry = parseDateTime(endDate, endTime);
      if (!expiry) {
        setPublishError("Select a valid end date and time.");
        return;
      }
    } else if (liveUntil !== "always available") {
      expiry = getPresetExpiry(start, liveUntil);
    }
    if (expiry && expiry.getTime() <= start.getTime()) {
      setPublishError("The end time must be after the publish time.");
      return;
    }

    const expectedStatus = mode === "schedule" ? "scheduled" : "live";
    const payload: TestPayload = { status: expectedStatus };
    if (mode === "schedule") payload.scheduled_date = start.toISOString();
    if (expiry) payload.expiry_date = expiry.toISOString();

    publishInFlightRef.current = true;
    setIsPublishing(true);
    try {
      await testsService.update(test.id, payload);
      const persisted = await testsService.get(test.id);
      if (persisted.status !== expectedStatus) throw new Error("The server did not confirm the requested publish status.");
      toast.success(mode === "schedule" ? "Test scheduled successfully" : "Test published successfully");
      navigate("/dashboard");
    } catch (error) {
      const message = getApiErrorMessage(error, "Unable to publish test.");
      setPublishError(message);
      toast.error(message);
    } finally {
      publishInFlightRef.current = false;
      setIsPublishing(false);
    }
  };

  const editQuestion = (index: number) => {
    navigate(`/tests/${test.id}/questions?question=${index + 1}`);
  };

  const liveOptions = [
    { value: "always available", label: "Always Available" },
    { value: "1 week", label: "1 Week" },
    { value: "2 weeks", label: "2 Weeks" },
    { value: "3 weeks", label: "3 Weeks" },
    { value: "1 month", label: "1 Month" },
    { value: "custom duration", label: "Custom Duration" },
  ];

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-[1160px] gap-5 pb-7">
        <p className="m-0 text-base text-[#666]">Test creation</p>
        <div className="flex items-center gap-4">
          <h1 className="text-[17px] font-bold">Test created</h1>
          <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[13px] ${test.questions.length === test.totalQuestions ? "border-[#63cba3] text-[#079e69]" : "border-[#ffbf3d] text-[#935f00]"}`}>
            <CheckCircle2 size={14} />
            {test.questions.length}/{test.totalQuestions} Questions done
          </span>
        </div>
        <TestSummaryCard test={test} onEdit={() => navigate(`/tests/${test.id}/edit`)} />
        <Card className="grid gap-5">
          <div className="flex items-center justify-between gap-4 max-[720px]:flex-col max-[720px]:items-start">
            <h2 className="m-0 text-[17px] font-bold">Question Preview</h2>
            <span className="rounded-full bg-brand-secondary px-3 py-1 text-sm font-semibold text-brand-secondaryText">
              {test.questions.length}/{test.totalQuestions} MCQ
            </span>
          </div>
          {test.questions.length ? (
            <div className="grid gap-4">
              {test.questions.map((question, questionIndex) => (
                <article key={question.id} className="grid gap-4 rounded-[7px] border border-brand-line bg-white p-4">
                  <div className="flex items-start justify-between gap-4 max-[720px]:flex-col">
                    <div className="grid gap-2">
                      <p className="m-0 text-sm font-semibold text-brand-blue">Question {questionIndex + 1}</p>
                      <h3 className="m-0 text-base font-semibold text-brand-ink">{question.text}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[#ecfffa] px-3 py-1 text-sm font-medium text-[#079e69]">{question.difficulty}</span>
                      <IconButton label={`Edit question ${questionIndex + 1}`} tone="plain" onClick={() => editQuestion(questionIndex)}>
                        <Pencil size={17} />
                      </IconButton>
                    </div>
                  </div>
                  {question.mediaUrl ? (
                    <img
                      className="max-h-64 w-full rounded-[7px] border border-brand-line object-contain"
                      src={question.mediaUrl}
                      alt={`Question ${questionIndex + 1} attachment`}
                    />
                  ) : null}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {question.options.map((option, optionIndex) => (
                      <div
                        key={`${question.id}-${optionIndex}`}
                        className={`rounded-[7px] border px-4 py-3 text-sm ${
                          question.correctOption === optionIndex
                            ? "border-[#63cba3] bg-[#f8fffc] font-semibold text-[#087b52]"
                            : "border-brand-line bg-brand-secondary/40 text-brand-ink"
                        }`}
                      >
                        {String.fromCharCode(65 + optionIndex)}. {option}
                      </div>
                    ))}
                  </div>
                  <div className="rounded-[7px] bg-brand-secondary p-4 text-sm text-brand-muted">
                    <span className="font-semibold text-brand-ink">Solution: </span>
                    {question.explanation}
                  </div>
                  <p className="m-0 text-xs text-brand-muted">
                    Marking: +{test.correctMarks} correct · {test.wrongMarks} incorrect · {test.unattemptMarks} unattempted
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="No questions added" description="Add questions before publishing this test." />
          )}
        </Card>
        <div className="grid gap-5 rounded-[7px] border border-brand-line bg-white p-6">
          {publishError ? (
            <div className="rounded-[7px] border border-brand-danger/40 bg-[#fff8f8] px-4 py-3 text-sm font-semibold text-brand-danger" role="alert">
              {publishError}
            </div>
          ) : null}
          <SegmentedControl
            ariaLabel="Publish mode"
            value={mode}
            onChange={setMode}
            options={[
              { value: "now", label: "Publish Now" },
              { value: "schedule", label: "Schedule Publish" }
            ]}
          />
          {mode === "schedule" ? (
            <>
              <h2 className="m-0 text-[17px] font-bold">Select Date and Time</h2>
              <div className="grid grid-cols-1 gap-x-12 gap-y-7 md:grid-cols-2">
                <DateInput placeholder="Select Date" value={scheduleDate} onChange={setScheduleDate} />
                <TimeSelect placeholder="Select Time" value={scheduleTime} onChange={setScheduleTime} />
              </div>
            </>
          ) : null}
          <h2 className="m-0 text-[17px] font-bold">Live Until</h2>
          <p className="text-brand-muted">Choose how long this test should remain available on the platform.</p>
          <div className="grid grid-cols-1 gap-x-20 gap-y-6 md:grid-cols-2">
            {liveOptions.map((opt) => (
              <RadioOption
                key={opt.value}
                name="liveUntil"
                value={opt.value}
                checked={liveUntil === opt.value}
                onChange={() => setLiveUntil(opt.value)}
                label={opt.label}
              />
            ))}
          </div>
          {liveUntil === "custom duration" ? (
            <div className="grid grid-cols-1 gap-x-12 gap-y-7 md:grid-cols-2">
              <DateInput placeholder="Select End Date" value={endDate} onChange={setEndDate} />
              <TimeSelect placeholder="Select End Time" value={endTime} onChange={setEndTime} />
            </div>
          ) : null}
          <div className="mt-2.5 flex items-center justify-end gap-5 max-[720px]:flex-col max-[720px]:items-stretch">
            <Button variant="secondary" size="lg" onClick={() => navigate("/dashboard")}>
              Cancel
            </Button>
            <Button
              size="lg"
              variant="primary"
              onClick={publish}
              disabled={test.questions.length !== test.totalQuestions || test.status === "Published" || test.status === "Scheduled"}
              isLoading={isPublishing}
            >
              {test.status === "Published" ? "Published" : test.status === "Scheduled" ? "Scheduled" : "Confirm"}
            </Button>
          </div>
        </div>
    </div>
  );
};
