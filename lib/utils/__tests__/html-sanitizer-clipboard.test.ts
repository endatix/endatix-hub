import { describe, expect, it } from "vitest";
import { htmlSanitizer } from "../html-sanitizer";

describe("htmlSanitizer clipboard preset", () => {
  it("keeps formatting and local image sources for matching, and drops script, handlers and unsafe links", () => {
    // Arrange
    const pasted =
      '<p><b>Bold</b> <i>it</i><br><img src="file:///C:/a/clip_image001.png" onerror="alert(1)">' +
      '<img src="cid:image002.png@01DA"><img src="blob:https://hub.test/1"><img src="data:image/png;base64,AA==">' +
      '<img src="javascript:alert(1)"><script>alert(1)</script><a href="javascript:alert(1)">x</a></p>';

    // Act
    const safe = htmlSanitizer.sanitize(
      pasted,
      htmlSanitizer.presets.clipboard,
    );

    // Assert
    expect(safe).toContain("<b>Bold</b> <i>it</i><br />");
    expect(safe).toContain('<img src="file:///C:/a/clip_image001.png" />');
    expect(safe).toContain('<img src="cid:image002.png@01DA" />');
    expect(safe).toContain('<img src="blob:https://hub.test/1" />');
    expect(safe).toContain('<img src="data:image/png;base64,AA==" />');
    expect(safe).not.toMatch(/<script|onerror|javascript:|alert/i);
  });
});
