import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "../../src/components/ui/button";
import { Input } from "../../src/components/ui/input";

describe("form controls", () => {
  it("only submits forms when the caller opts in", () => {
    expect(renderToStaticMarkup(<Button>Cancel</Button>)).toContain('type="button"');
    expect(renderToStaticMarkup(<Button type="submit">Save</Button>)).toContain('type="submit"');
  });

  it("associates the label and error with the input without losing its help text", () => {
    const markup = renderToStaticMarkup(
      <Input
        id="account"
        label="GitHub account"
        error="Enter a username."
        aria-describedby="account-help"
      />,
    );

    expect(markup).toContain('<label for="account">GitHub account</label>');
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toContain('aria-describedby="account-help account-error"');
    expect(markup).toContain('id="account-error">Enter a username.');
  });
});
