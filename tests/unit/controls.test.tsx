// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "../../src/components/ui/button";
import { Input } from "../../src/components/ui/input";

afterEach(cleanup);

describe("form controls", () => {
  it("only submits forms when the caller opts in", () => {
    render(
      <>
        <Button>Cancel</Button>
        <Button type="submit">Save</Button>
      </>,
    );

    expect(screen.getByRole("button", { name: "Cancel" }).getAttribute("type")).toBe("button");
    expect(screen.getByRole("button", { name: "Save" }).getAttribute("type")).toBe("submit");
  });

  it("associates the label and error with the input without losing its help text", () => {
    render(
      <>
        <span id="account-help">Use your GitHub login.</span>
        <Input
          id="account"
          label="GitHub account"
          error="Enter a username."
          aria-describedby="account-help"
        />
      </>,
    );

    const input = screen.getByRole("textbox", {
      name: "GitHub account",
      description: "Use your GitHub login. Enter a username.",
    });
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });
});
