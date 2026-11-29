import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LearnerCourses } from "@/components/academy-learner-courses";

const read = vi.hoisted(() => vi.fn());
const certify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/academy-certification.functions", () => ({
  updateCourseCertification: certify,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => (
    <a href="/dashboard/courses">{children}</a>
  ),
  useSearch: () => "course-id",
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (handler: unknown) => handler }));
vi.mock("@/lib/academy-enrollment.functions", () => ({
  readEnrolledCourse: read,
  listMyCourses: vi.fn(),
  downloadEnrolledLessonMaterial: vi.fn(),
}));

function openCourse(sections: unknown[]) {
  certify.mockReset();
  certify.mockResolvedValue({ eligible: false, certificateId: null, modules: [] });
  read.mockResolvedValue({ title: "Data Analysis", description: "", sections });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LearnerCourses userId="learner-id" />
    </QueryClientProvider>,
  );
}

describe("Enrolled course content", () => {
  it("opens the first published lesson without a second click", async () => {
    openCourse([
      {
        id: "section",
        title: "Getting started",
        description: "",
        lessons: [
          {
            id: "first",
            title: "Introduction",
            lesson_type: "article",
            article_content: "First lesson body",
          },
          {
            id: "second",
            title: "Practice",
            lesson_type: "article",
            article_content: "Second lesson body",
          },
        ],
      },
    ]);

    expect((await screen.findByText("First lesson body")).closest("details")).toHaveAttribute(
      "open",
    );
    expect(screen.getByText("Second lesson body").closest("details")).not.toHaveAttribute("open");
  });

  it("plays a YouTube link inside the open lesson and removes the player on close", async () => {
    openCourse([
      {
        id: "module",
        title: "Module 1",
        description: "",
        lessons: [
          {
            id: "video",
            title: "Video lesson",
            lesson_type: "video",
            video_url: "https://youtu.be/M7lc1UVf-VE?t=30",
          },
          {
            id: "preview",
            title: "Second video",
            lesson_type: "video",
            video_url: "https://example.org/lesson.mp4?token=example",
          },
        ],
      },
    ]);

    const player = await screen.findByTitle("Video lesson");
    expect(player).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?playsinline=1&start=30&autoplay=1&mute=1",
    );
    expect(screen.queryByLabelText("Second video")).not.toBeInTheDocument();

    const details = player.closest("details")!;
    details.open = false;
    fireEvent(details, new Event("toggle"));
    await waitFor(() => expect(screen.queryByTitle("Video lesson")).not.toBeInTheDocument());

    const second = screen.getByText("Second video").closest("details")!;
    second.open = true;
    fireEvent(second, new Event("toggle"));
    const video = await screen.findByLabelText("Second video");
    expect(video).toHaveAttribute("src", "https://example.org/lesson.mp4?token=example");
    expect(video).toHaveAttribute("autoplay");
  });

  it("shows enrollment succeeded when there are no published lessons", async () => {
    openCourse([]);
    expect(await screen.findByRole("status", { name: "" })).toBeInTheDocument();
    expect(
      await screen.findByText(/You’re enrolled. This course has no published lessons yet./),
    ).toBeVisible();
  });
  it("unlocks the module quiz after completion and requests a certificate after passing", async () => {
    openCourse([
      {
        id: "module-one",
        title: "Module 1",
        description: "",
        lessons: [
          { id: "lesson", title: "Start", lesson_type: "article", article_content: "Lesson" },
        ],
      },
    ]);
    const question = {
      type: "multiple_choice",
      prompt: "Pick four",
      choices: ["4", "5", "6", "7"],
    };
    const quiz = { revision: "revision", passPercent: 70, questions: [question] };
    certify.mockImplementation(async ({ data }) => {
      const completed = data.operation !== "read";
      const passed = data.operation === "submit" || data.operation === "issue";
      return {
        eligible: passed,
        certificateId: data.operation === "issue" ? "certificate-id" : null,
        modules: [
          {
            sectionId: "module-one",
            completed,
            passed,
            score: passed ? 100 : null,
            quiz: completed ? quiz : null,
          },
        ],
      };
    });
    const done = await screen.findByRole("button", { name: "Mark as completed" });
    expect(screen.queryByText("Pick four")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request certificate" })).toBeDisabled();
    fireEvent.click(done);
    expect(await screen.findByRole("heading", { name: "Module quiz" })).toHaveFocus();
    fireEvent.click(await screen.findByRole("radio", { name: "4" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit quiz" }));
    const request = screen.getByRole("button", { name: "Request certificate" });
    await waitFor(() => expect(request).toBeEnabled());
    fireEvent.click(request);
    expect(await screen.findByRole("link", { name: "View certificate" })).toBeVisible();
    expect(certify.mock.calls.map(([input]) => input.data.operation)).toEqual([
      "read",
      "complete",
      "submit",
      "issue",
    ]);
  });
  it("sends mixed quiz answers and shows pending essay review", async () => {
    openCourse([
      {
        id: "module-one",
        title: "Module 1",
        description: "",
        lessons: [
          { id: "lesson", title: "Start", lesson_type: "article", article_content: "Lesson" },
        ],
      },
    ]);
    certify.mockImplementation(async ({ data }) => ({
      eligible: false,
      certificateId: null,
      modules: [
        {
          sectionId: "module-one",
          completed: true,
          passed: false,
          score: null,
          pendingReview: data.operation === "submit",
          quiz: {
            revision: "revision",
            passPercent: 70,
            questions: [
              { type: "multiple_choice", prompt: "Pick four", choices: ["4", "5", "6", "7"] },
              { type: "fill_blank", prompt: "Fill the gap" },
              { type: "essay", prompt: "Explain your answer" },
            ],
          },
        },
      ],
    }));

    fireEvent.click(await screen.findByRole("radio", { name: "4" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Fill in the blank" }), {
      target: { value: "Data" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Essay answer" }), {
      target: { value: "My explanation" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit quiz" }));
    expect(await screen.findByText(/An instructor will grade your essay answers/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Request certificate" })).toBeDisabled();
    expect(certify).toHaveBeenLastCalledWith({
      data: {
        operation: "submit",
        courseId: "course-id",
        sectionId: "module-one",
        revision: "revision",
        answers: [0, "Data", "My explanation"],
      },
    });
  });
  it("advances after saving and lets the learner revisit the previous quiz", async () => {
    const sections = ["module-one", "module-two"].map((id, index) => ({
      id,
      title: `Module ${index + 1}`,
      description: "",
      lessons: [
        {
          id: `lesson-${index}`,
          title: `Lesson ${index + 1}`,
          lesson_type: "article",
          article_content: `Content ${index + 1}`,
        },
      ],
    }));
    openCourse(sections);
    certify.mockImplementation(async ({ data }) => ({
      eligible: false,
      certificateId: null,
      modules: sections.map(({ id }) => ({
        sectionId: id,
        completed: id === "module-one" && data.operation === "complete",
        passed: false,
        score: null,
        quiz:
          id === "module-one" && data.operation === "complete"
            ? {
                revision: "revision",
                passPercent: 70,
                questions: [{ type: "essay", prompt: "What did you learn?" }],
              }
            : null,
      })),
    }));

    const complete = await screen.findByRole("button", { name: "Mark as completed" });
    expect(screen.queryByRole("heading", { name: "Module 2" })).not.toBeInTheDocument();
    fireEvent.click(complete);

    expect(await screen.findByRole("heading", { name: "Module 2" })).toHaveFocus();
    expect(screen.getByText("Content 2")).toBeVisible();
    expect(certify).toHaveBeenLastCalledWith({
      data: { operation: "complete", courseId: "course-id", sectionId: "module-one" },
    });
    const selector = screen.getByRole("combobox", { name: "Course modules" });
    expect(selector).toHaveValue("module-two");
    fireEvent.change(selector, { target: { value: "module-one" } });
    expect(screen.getByText("What did you learn?")).toBeVisible();
    expect(screen.getByRole("button", { name: "Next module" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Request certificate" })).toBeDisabled();
  });
});
