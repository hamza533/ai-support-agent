using Microsoft.Extensions.Configuration;
using Npgsql;

namespace Brightline.Data;

/// <summary>
/// Normalises PostgreSQL connection strings at start-up. Accepts Npgsql keyword strings and the
/// <c>postgres://</c> / <c>postgresql://</c> URIs that Neon, Render and most hosts hand out, and never echoes a value in an
/// error (Npgsql's own parse errors include the whole string, password and all). Also compiled into the legacy API
/// (linked file) – the two apps share no project references.
/// </summary>
public static class PostgresConnectionString
{
    /// <summary>Rewrites every <c>ConnectionStrings:*</c> value in place (later configuration source wins).</summary>
    public static void NormalizePostgresConnectionStrings(this IConfigurationManager configuration)
    {
        var values = configuration.GetSection("ConnectionStrings").GetChildren()
            .Where(c => !string.IsNullOrWhiteSpace(c.Value))
            .ToDictionary(c => c.Path, c => (string?)Normalize(c.Key, c.Value!));
        if (values.Count > 0)
        {
            configuration.AddInMemoryCollection(values);
        }
    }

    public static string Normalize(string name, string value)
    {
        var text = value.Trim();
        try
        {
            return IsUri(text) ? FromUri(new Uri(text)).ConnectionString : new NpgsqlConnectionStringBuilder(text).ConnectionString;
        }
        catch (Exception ex) when (ex is ArgumentException or FormatException or UriFormatException or KeyNotFoundException or OverflowException)
        {
            throw new InvalidOperationException(
                $"ConnectionStrings:{name} is not a valid PostgreSQL connection string. Use keyword format " +
                "(Host=…;Database=…;Username=…;Password=…;SSL Mode=Require) or a postgresql://user:password@host/database URI.");
        }
    }

    private static bool IsUri(string text) =>
        text.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) || text.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase);

    private static NpgsqlConnectionStringBuilder FromUri(Uri uri)
    {
        var builder = new NpgsqlConnectionStringBuilder { Host = uri.Host };
        if (uri.Port > 0)
        {
            builder.Port = uri.Port;
        }

        var database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/'));
        if (database.Length > 0)
        {
            builder.Database = database;
        }

        var userInfo = uri.UserInfo.Split(':', 2);
        if (userInfo[0].Length > 0)
        {
            builder.Username = Uri.UnescapeDataString(userInfo[0]);
        }

        if (userInfo.Length == 2)
        {
            builder.Password = Uri.UnescapeDataString(userInfo[1]);
        }

        foreach (var pair in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var parts = pair.Split('=', 2);
            var key = Uri.UnescapeDataString(parts[0]).ToLowerInvariant();
            var val = parts.Length == 2 ? Uri.UnescapeDataString(parts[1]) : string.Empty;
            switch (key)
            {
                case "sslmode":
                    builder.SslMode = Enum.Parse<SslMode>(val.Replace("-", string.Empty, StringComparison.Ordinal), ignoreCase: true);
                    break;
                case "channel_binding":
                    builder.ChannelBinding = Enum.Parse<ChannelBinding>(val, ignoreCase: true);
                    break;
                case "connect_timeout":
                    builder.Timeout = int.Parse(val, System.Globalization.CultureInfo.InvariantCulture);
                    break;
                case "application_name":
                    builder.ApplicationName = val;
                    break;
                default:
                    break; // libpq-only options (e.g. options=…) are ignored
            }
        }

        return builder;
    }
}
