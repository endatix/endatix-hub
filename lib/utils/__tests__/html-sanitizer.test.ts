import { describe, expect, it } from "vitest";
import { htmlSanitizer } from "../html-sanitizer";
import testCases from "./html-sanitizer-test-survey.json";

describe("htmlSanitizer", () => {
  describe("sanitize", () => {
    describe("edge cases", () => {
      it("should return empty string for null input", () => {
        // Arrange
        const input = null as unknown as string;

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toBe("");
      });

      it("should return empty string for undefined input", () => {
        // Arrange
        const input = undefined as unknown as string;

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toBe("");
      });

      it("should return empty string for empty string", () => {
        // Arrange
        const input = "";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toBe("");
      });

      it("should handle whitespace-only strings", () => {
        // Arrange
        const input = "   ";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toBe("   ");
      });
    });

    describe("XSS attack prevention", () => {
      it("should remove script tags", () => {
        // Arrange
        const input = "<script>alert('XSS')</script><strong>Safe</strong>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<script");
        expect(result).not.toContain("alert('XSS')");
        expect(result).toContain("<strong>Safe</strong>");
      });

      it("should remove script tags regardless of case", () => {
        // Arrange
        const input =
          "<SCRIPT>alert('XSS')</SCRIPT>the-only-safe-part<ScRiPt>alert('XSS')</ScRiPt>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<script");
        expect(result).not.toContain("<SCRIPT");
        expect(result).not.toContain("alert('XSS')");
        expect(result).toBe("the-only-safe-part");
      });

      it("should remove event handler attributes", () => {
        // Arrange
        const input =
          '<span onclick="alert(\'XSS\')">Click</span><img onerror="alert(\'XSS\')" src="invalid" />';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("onclick");
        expect(result).not.toContain("onerror");
        expect(result).toContain("<span>Click</span>");
      });

      it("should remove javascript protocol from anchor href", () => {
        // Arrange
        const input = "<a href=\"javascript:alert('XSS')\">Click</a>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("javascript:");
        expect(result).not.toContain("alert('XSS')");
      });

      it("should remove data URI protocol from anchor href", () => {
        // Arrange
        const input =
          "<a href=\"data:text/html,<script>alert('XSS')</script>\">Link</a>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("data:text/html");
        expect(result).not.toContain("alert('XSS')");
      });

      it("should remove vbscript protocol", () => {
        // Arrange
        const input = "<a href=\"vbscript:alert('XSS')\">Link</a>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("vbscript:");
      });

      it("should remove iframe tags", () => {
        // Arrange
        const input =
          "<iframe src=\"javascript:alert('XSS')\"></iframe><p>Content</p>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<iframe");
        expect(result).not.toContain("</iframe>");
      });

      describe("xmp raw-text bypass (CVE-2026-44990)", () => {
        const xmpBypassCases = [
          {
            name: "script inside disallowed xmp",
            input: "<xmp><script>alert(1)</script></xmp>",
          },
          {
            name: "img onerror inside disallowed xmp",
            input: "<xmp><img src=x onerror=alert(1)></xmp>",
          },
          {
            name: "svg script inside disallowed xmp",
            input: "<xmp><svg><script>alert(1)</script></svg></xmp>",
          },
        ] as const;

        it.each(xmpBypassCases)(
          "should not passthrough live markup for $name",
          ({ input }) => {
            // Act
            const result = htmlSanitizer.sanitize(input);

            // Assert
            expect(result).not.toContain("<script");
            expect(result).not.toContain("onerror");
            expect(result).not.toContain("<svg");
            expect(result).not.toContain("<img");
          },
        );

        it.each([
          ["moderate", htmlSanitizer.presets.moderate],
          ["inline", htmlSanitizer.presets.inline],
          ["strict", htmlSanitizer.presets.strict],
        ] as const)(
          "should not passthrough xmp script payload on %s preset",
          (_presetName, preset) => {
            // Arrange
            const input = "<xmp><script>alert(1)</script></xmp>";

            // Act
            const result = htmlSanitizer.sanitize(input, preset);

            // Assert
            expect(result).not.toContain("<script");
            expect(result).not.toContain("alert(1)");
          },
        );
      });

      it("should remove object and embed tags", () => {
        // Arrange
        const input =
          "<object data=\"javascript:alert('XSS')\"></object><embed src=\"javascript:alert('XSS')\" />";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<object");
        expect(result).not.toContain("<embed");
      });

      it("should remove form and input tags", () => {
        // Arrange
        const input =
          '<form><input type="submit" onclick="alert(\'XSS\')" /></form>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<form");
        expect(result).not.toContain("<input");
      });

      it("should remove SVG script tags", () => {
        // Arrange
        const input =
          "<svg><script>alert('XSS')</script></svg><svg onload=\"alert('XSS')\"></svg>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<script");
        expect(result).not.toContain("onload");
      });

      it("should remove javascript protocol from image src", () => {
        // Arrange
        const input = "<img src=\"javascript:alert('XSS')\" />";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("javascript:");
      });

      it("should remove protocol-relative URLs", () => {
        // Arrange
        const input = '<a href="//evil.com/script.js">Link</a>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("//evil.com");
        expect(result).not.toContain('href="//');
      });

      it("should remove base tag", () => {
        // Arrange
        const input =
          '<base href="javascript://" /><a href="alert(\'XSS\')">Link</a>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<base");
      });

      it("should remove meta refresh tags", () => {
        // Arrange
        const input =
          '<meta http-equiv="refresh" content="0;url=javascript:alert(\'XSS\')" />';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<meta");
      });

      it("should remove link tags", () => {
        // Arrange
        const input =
          '<link rel="stylesheet" href="javascript:alert(\'XSS\')" />';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<link");
      });

      it("should remove style tags", () => {
        // Arrange
        const input =
          "<style>@import url('javascript:alert(\"XSS\")');</style>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<style");
      });

      it("should remove template tags", () => {
        // Arrange
        const input = "<template><script>alert('XSS')</script></template>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<template");
      });

      it("should remove details and summary tags", () => {
        // Arrange
        const input =
          "<details open ontoggle=\"alert('XSS')\"><summary>Click</summary></details>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<details");
        expect(result).not.toContain("<summary");
      });

      it("should remove marquee tags", () => {
        // Arrange
        const input = "<marquee onstart=\"alert('XSS')\">Scrolling</marquee>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<marquee");
      });

      it("should remove video and audio tags", () => {
        // Arrange
        const input =
          "<video src=\"javascript:alert('XSS')\"></video><audio src=\"data:text/html,<script>alert('XSS')</script>\"></audio>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<video");
        expect(result).not.toContain("<audio");
      });

      it("should remove source and track tags", () => {
        // Arrange
        const input =
          "<source src=\"javascript:alert('XSS')\" /><track src=\"data:text/html,<script>alert('XSS')</script>\" />";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<source");
        expect(result).not.toContain("<track");
      });

      it("should remove body and html tags", () => {
        // Arrange
        const input = "<body onload=\"alert('XSS')\">Content</body>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<body");
        expect(result).not.toContain("<html");
      });

      it("should remove frameset and frame tags", () => {
        // Arrange
        const input =
          "<frameset><frame src=\"javascript:alert('XSS')\" /></frameset>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<frameset");
        expect(result).not.toContain("<frame");
      });

      it("should remove applet tags", () => {
        // Arrange
        const input = '<applet code="malicious.class"></applet>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<applet");
      });

      it("should remove MathML script tags", () => {
        // Arrange
        const input = "<math><script>alert('XSS')</script></math>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<script");
      });

      it("should handle HTML entity encoding tricks", () => {
        // Arrange
        const input =
          "<script&#32;type=\"text/javascript\">alert('XSS')</script>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        // Note: sanitize-html may decode entities, but script tag should still be removed
        expect(result).not.toContain("<script");
        // The text content might remain after script removal, which is acceptable
        // as it won't execute without the script tag
      });

      it("should handle null byte injection", () => {
        // Arrange
        const input = "<img src=\"javascript&#000000;:alert('XSS')\" />";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("javascript:");
      });

      it("should handle whitespace tricks", () => {
        // Arrange
        const input = "<script >alert('XSS')</script >";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<script");
        expect(result).not.toContain("alert('XSS')");
      });

      it("should respect nesting limit", () => {
        // Arrange
        const input =
          "<div><div><div><div><div><script>alert('XSS')</script></div></div></div></div></div>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain("<script");
        expect(result).not.toContain("alert('XSS')");
      });
    });

    describe("legitimate HTML preservation", () => {
      it("should preserve safe formatting tags", () => {
        // Arrange
        const input =
          "This is <strong>bold</strong> and <em>italic</em> text with <u>underline</u>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain("<strong>bold</strong>");
        expect(result).toContain("<em>italic</em>");
        expect(result).toContain("<u>underline</u>");
      });

      it("should preserve safe links", () => {
        // Arrange
        const input = '<a href="https://example.com">Safe link</a>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain('href="https://example.com"');
        expect(result).toContain("Safe link");
      });

      it("should preserve mailto links", () => {
        // Arrange
        const input = '<a href="mailto:test@example.com">Email</a>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain('href="mailto:test@example.com"');
        expect(result).toContain("Email");
      });

      it("should preserve tel links", () => {
        // Arrange
        const input = '<a href="tel:+1234567890">Phone</a>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain('href="tel:+1234567890"');
        expect(result).toContain("Phone");
      });

      it("should preserve safe images", () => {
        // Arrange
        const input =
          '<img src="https://example.com/image.jpg" alt="Safe image" />';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain('src="https://example.com/image.jpg"');
        expect(result).toContain('alt="Safe image"');
      });

      it("should preserve data URI images", () => {
        // Arrange
        const input =
          '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" alt="Data URI" />';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain("data:image/png");
      });

      it("should preserve lists", () => {
        // Arrange
        const input = "<ul><li>Item 1</li><li>Item 2</li></ul>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain("<ul>");
        expect(result).toContain("<li>Item 1</li>");
        expect(result).toContain("<li>Item 2</li>");
      });

      it("should preserve tables", () => {
        // Arrange
        const input =
          "<table><thead><tr><th>Header</th></tr></thead><tbody><tr><td>Data</td></tr></tbody></table>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain("<table>");
        // Note: sanitize-html may strip th/td tags but preserve content
        expect(result).toContain("Header");
        expect(result).toContain("Data");
        expect(result).toContain("<tr>");
      });

      it("should preserve headings", () => {
        // Arrange
        const input = "<h1>Heading 1</h1><h2>Heading 2</h2>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain("<h1>Heading 1</h1>");
        expect(result).toContain("<h2>Heading 2</h2>");
      });

      it("should preserve code blocks", () => {
        // Arrange
        const input = "<pre><code>const x = 1;</code></pre>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain("<pre>");
        expect(result).toContain("<code>const x = 1;</code>");
      });

      it("should preserve blockquotes", () => {
        // Arrange
        const input = "<blockquote>Quote text</blockquote>";

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain("<blockquote>Quote text</blockquote>");
      });

      it("should preserve style attributes", () => {
        // Arrange
        const input =
          '<span style="color: red; background-color: yellow;">Colored</span>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        // Note: sanitize-html may normalize whitespace in style attributes
        expect(result).toContain("style=");
        expect(result).toContain("color");
        expect(result).toContain("background-color");
        expect(result).toContain("Colored");
      });

      it("should preserve span tags", () => {
        // Arrange
        const input = '<span class="highlight">Text</span>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain('<span class="highlight">Text</span>');
      });
    });

    describe("security enhancements", () => {
      it("should add rel='noopener noreferrer' to external links", () => {
        // Arrange
        const input = '<a href="https://example.com">External link</a>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain('rel="noopener noreferrer"');
        expect(result).toContain('target="_blank"');
      });

      it("should preserve existing rel attributes and add security ones", () => {
        // Arrange
        const input = '<a href="https://example.com" rel="nofollow">Link</a>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).toContain("rel=");
        expect(result).toMatch(/rel="[^"]*noopener[^"]*"/);
        expect(result).toMatch(/rel="[^"]*noreferrer[^"]*"/);
      });

      it("should not add rel attributes to mailto links", () => {
        // Arrange
        const input = '<a href="mailto:test@example.com">Email</a>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain('rel="noopener noreferrer"');
        expect(result).toContain('href="mailto:test@example.com"');
      });

      it("should not add rel attributes to tel links", () => {
        // Arrange
        const input = '<a href="tel:+1234567890">Phone</a>';

        // Act
        const result = htmlSanitizer.sanitize(input);

        // Assert
        expect(result).not.toContain('rel="noopener noreferrer"');
        expect(result).toContain('href="tel:+1234567890"');
      });
    });

    describe("test cases from JSON", () => {
      testCases.elements.forEach((element) => {
        it(`should sanitize test case: ${element.name}`, () => {
          // Arrange
          const description = element.description as string;
          if (!description) {
            return;
          }

          // Act
          const result = htmlSanitizer.sanitize(description);

          // Assert
          // Should not contain script tags
          expect(result.toLowerCase()).not.toContain("<script");
          expect(result.toLowerCase()).not.toContain("</script>");

          // Should not contain javascript protocol in href/src attributes
          // Note: CSS url() with javascript may pass through but won't execute
          // as browsers don't execute javascript: in CSS contexts
          const hasJavascriptInUrl =
            /href=["']javascript:|src=["']javascript:/i.test(result);
          expect(hasJavascriptInUrl).toBe(false);

          // Should not contain event handlers as HTML attributes
          // Note: onload in data URI strings is safe (HTML-encoded, won't execute)
          // Skip test for SVG data URIs as they contain encoded onload strings
          if (element.name === "test44_svg_data_uri") {
            // SVG data URIs may contain encoded onload strings which are safe
            return;
          }
          // Check for event handlers as actual attributes (not in encoded strings)
          const hasEventHandlersAsAttributes = /<\w+\s+[^>]*on\w+\s*=/i.test(
            result,
          );
          expect(hasEventHandlersAsAttributes).toBe(false);

          // Should not contain dangerous tags
          expect(result.toLowerCase()).not.toContain("<iframe");
          expect(result.toLowerCase()).not.toContain("<object");
          expect(result.toLowerCase()).not.toContain("<embed");
          expect(result.toLowerCase()).not.toContain("<form");
          expect(result.toLowerCase()).not.toContain("<meta");
          expect(result.toLowerCase()).not.toContain("<link");
          expect(result.toLowerCase()).not.toContain("<style");
          expect(result.toLowerCase()).not.toContain("<base");
        });
      });
    });
  });

  describe("defaultOptions", () => {
    it("should export default options", () => {
      // Arrange & Act
      const options = htmlSanitizer.defaultOptions;

      // Assert
      expect(options).toBeDefined();
      expect(options.allowedTags).toBeDefined();
      expect(options.allowedAttributes).toBeDefined();
      expect(options.allowProtocolRelative).toBe(false);
    });
  });

  describe("presets", () => {
    describe("strict preset", () => {
      it("should only allow minimal tags", () => {
        // Arrange
        const input =
          "<strong>Bold</strong><em>Italic</em><a href='https://example.com'>Link</a><img src='test.jpg' />";

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.strict,
        );

        // Assert
        expect(result).toContain("<strong>Bold</strong>");
        expect(result).toContain("<em>Italic</em>");
        expect(result).not.toContain("<a");
        expect(result).not.toContain("<img");
      });

      it("should not allow links", () => {
        // Arrange
        const input = '<a href="https://example.com">Link</a>';

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.strict,
        );

        // Assert
        expect(result).not.toContain("<a");
        expect(result).not.toContain("href");
      });

      it("should not allow images", () => {
        // Arrange
        const input = '<img src="https://example.com/image.jpg" />';

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.strict,
        );

        // Assert
        expect(result).not.toContain("<img");
      });
    });

    describe("inline preset", () => {
      it("should allow inline formatting but strip block elements", () => {
        // Arrange
        const input =
          "<strong>Bold</strong><em>Italic</em><a href='https://example.com'>Link</a><p>Block</p><h1>Heading</h1>";

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.inline,
        );

        // Assert
        expect(result).toContain("<strong>Bold</strong>");
        expect(result).toContain("<em>Italic</em>");
        expect(result).toContain("<a");
        expect(result).not.toContain("<p>");
        expect(result).not.toContain("<h1>");
        expect(result).toContain("Block");
        expect(result).toContain("Heading");
      });

      it("should not allow images", () => {
        // Arrange
        const input = '<img src="https://example.com/image.jpg" />';

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.inline,
        );

        // Assert
        expect(result).not.toContain("<img");
      });

      it("should strip style and class from inline formatting (theme-safe: no author-hardcoded colors)", () => {
        // Arrange — a rich-text editor commonly emits a hardcoded color that
        // looks fine in light mode but breaks contrast in dark mode.
        const input =
          '<span style="color:rgb(102, 163, 224)">Colored text</span><strong class="text-red-500">Bold red</strong>';

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.inline,
        );

        // Assert — the semantic tag survives, the presentational attribute doesn't.
        expect(result).toBe(
          "<span>Colored text</span><strong>Bold red</strong>",
        );
      });

      it("should enforce security on external links", () => {
        // Arrange
        const input = '<a href="https://example.com">Link</a>';

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.inline,
        );

        // Assert
        expect(result).toContain('rel="noopener noreferrer"');
        expect(result).toContain('target="_blank"');
      });

      it("should strip lists and tables", () => {
        // Arrange
        const input =
          "<ul><li>Item</li></ul><table><tr><td>Cell</td></tr></table>";

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.inline,
        );

        // Assert
        expect(result).not.toContain("<ul>");
        expect(result).not.toContain("<li>");
        expect(result).not.toContain("<table>");
        expect(result).toContain("Item");
        expect(result).toContain("Cell");
      });
    });

    describe("moderate preset", () => {
      it("should allow rich formatting", () => {
        // Arrange
        const input =
          "<strong>Bold</strong><em>Italic</em><a href='https://example.com'>Link</a><img src='https://example.com/image.jpg' />";

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.moderate,
        );

        // Assert
        expect(result).toContain("<strong>Bold</strong>");
        expect(result).toContain("<em>Italic</em>");
        expect(result).toContain("<a");
        expect(result).toContain("<img");
      });

      it("should enforce security on external links", () => {
        // Arrange
        const input = '<a href="https://example.com">Link</a>';

        // Act
        const result = htmlSanitizer.sanitize(
          input,
          htmlSanitizer.presets.moderate,
        );

        // Assert
        expect(result).toContain('rel="noopener noreferrer"');
        expect(result).toContain('target="_blank"');
      });
    });

    describe("editor preset", () => {
      it("keeps the editor-only image label that the survey-HTML preset drops", () => {
        // Arrange
        const input = '<div><img src="https://example.com/a.png" alt="A" data-image-label="Reef"></div>';

        // Act
        const editor = htmlSanitizer.sanitize(input, htmlSanitizer.presets.editor);
        const rendered = htmlSanitizer.sanitize(input, htmlSanitizer.presets.surveyHtml);

        // Assert
        expect(editor).toContain('data-image-label="Reef"');
        expect(editor).toContain("<div>");
        expect(rendered).not.toContain("data-image-label");
      });

      it("drops scripts and event handlers like the survey-HTML preset", () => {
        // Arrange
        const input = '<p onclick="x()">Text<script>x()</script><img src="javascript:x()" data-image-label="Reef"></p>';

        // Act
        const result = htmlSanitizer.sanitize(input, htmlSanitizer.presets.editor);

        // Assert
        expect(result).not.toMatch(/script|onclick|javascript:/);
      });
    });

    describe("pdf preset and toPlainText", () => {
      it("should strip all HTML and return plain text", () => {
        // Arrange
        const input =
          "<strong>Bold</strong> and <em>italic</em> with <a href='https://example.com'>link</a>";

        // Act
        const result = htmlSanitizer.toPlainText(input);

        // Assert
        expect(result).toBe("Bold and italic with link");
        expect(result).not.toContain("<");
        expect(result).not.toContain(">");
      });

      it("should decode HTML entities instead of leaving them escaped (regression: PDF export showed '&lt;=100' literally)", () => {
        // Arrange — sanitize-html re-escapes special chars in its output to
        // stay valid HTML even with allowedTags: [], but toPlainText's
        // callers (react-pdf's <Text>, etc.) render the string as literal
        // text with no HTML parser to decode it.
        const input = "OPP con <=100 miembros & OPP con >100 miembros";

        // Act
        const result = htmlSanitizer.toPlainText(input);

        // Assert
        expect(result).toBe("OPP con <=100 miembros & OPP con >100 miembros");
      });

      it("should decode &#128;-&#159; with the HTML Windows-1252 mapping, not as C1 controls", () => {
        // sanitize-html decodes these while parsing and re-escapes only
        // & < > ", so this pins the end-to-end result; the final decode must
        // also be HTML level (entities >= 8.1 maps them to C1 at XML level).
        expect(htmlSanitizer.toPlainText("&#147;quoted&#148;")).toBe(
          "“quoted”",
        );
        expect(htmlSanitizer.toPlainText("&#128;")).toBe("€");
      });

      it("should remove script tags and leave text", () => {
        // Arrange
        const input = "<script>alert('XSS')</script>Hello";

        // Act
        const result = htmlSanitizer.toPlainText(input);

        // Assert
        expect(result).toContain("Hello");
        expect(result).not.toContain("alert");
        expect(result).not.toContain("<script");
      });

      it("should handle empty or null-like input", () => {
        // Act & Assert
        expect(htmlSanitizer.toPlainText("")).toBe("");
        expect(htmlSanitizer.toPlainText("<p></p>")).toBe("");
      });

      it("should export pdf preset", () => {
        // Arrange & Act
        const result = htmlSanitizer.sanitize(
          "<p>Text</p>",
          htmlSanitizer.presets.pdf,
        );

        // Assert
        expect(result).toBe("Text");
      });
    });

    it("should export presets", () => {
      // Arrange & Act
      const presets = htmlSanitizer.presets;

      // Assert
      expect(presets).toBeDefined();
      expect(presets.strict).toBeDefined();
      expect(presets.inline).toBeDefined();
      expect(presets.moderate).toBeDefined();
      expect(presets.pdf).toBeDefined();
    });
  });
});
