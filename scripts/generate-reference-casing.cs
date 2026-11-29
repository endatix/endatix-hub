// Run from the Hub root with the API's .NET SDK:
// dotnet run --file scripts/generate-reference-casing.cs features/forms/publish-form/reference-casing.json
using System.Text;

internal static class ReferenceCasing
{
    public static void Main(string[] args)
    {
        var lower = new List<(int Source, int Target)>();
        var ordinal = new List<(int Source, int Target)>();
        var representatives = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        for (var code = 0; code <= 0x10ffff; code++)
        {
            if (!Rune.IsValid(code)) continue;
            var character = new Rune(code).ToString();
            var lowered = Rune.GetRuneAt(character.ToLowerInvariant(), 0).Value;
            if (code != lowered) lower.Add((code, lowered));
            if (!representatives.TryAdd(character, code)) ordinal.Add((code, representatives[character]));
        }
        File.WriteAllText(args.Single(), "{\n  \"lower\": [\n" + Ranges(lower) +
            "\n  ],\n  \"ordinal\": [\n" + Ranges(ordinal) + "\n  ]\n}\n");
    }

    // Each range maps source to source + offset, at stride 1 or 2.
    private static string Ranges(List<(int Source, int Target)> pairs)
    {
        var ranges = new List<string>();
        for (int index = 0; index < pairs.Count;)
        {
            var (start, target) = pairs[index++];
            var offset = target - start;
            var end = start;
            var stride = index < pairs.Count && pairs[index].Source == start + 2 ? 2 : 1;
            while (index < pairs.Count && pairs[index] == (end + stride, end + stride + offset))
                end = pairs[index++].Source;
            ranges.Add($"    [{start}, {end}, {stride}, {offset}]");
        }
        return string.Join(",\n", ranges);
    }
}
