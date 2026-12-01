using Brightline.Data;
using Microsoft.Extensions.Configuration;
using Npgsql;

namespace Brightline.UnitTests.Data;

/// <summary>
/// Found on the first Render deploy: Neon hands out postgresql:// URIs, Npgsql only parses keyword strings, and its
/// parse error printed the whole string – password included – into the service logs.
/// </summary>
public sealed class PostgresConnectionStringTests
{
    private const string Secret = "s3cret-not-real";

    [Fact]
    public void A_neon_style_uri_becomes_a_keyword_connection_string()
    {
        var result = new NpgsqlConnectionStringBuilder(PostgresConnectionString.Normalize("App",
            $"postgresql://app_owner:{Secret}@ep-example-pooler.us-west-2.aws.neon.tech/brightline_app?sslmode=require&channel_binding=require"));

        Assert.Equal("ep-example-pooler.us-west-2.aws.neon.tech", result.Host);
        Assert.Equal(5432, result.Port);
        Assert.Equal("brightline_app", result.Database);
        Assert.Equal("app_owner", result.Username);
        Assert.Equal(Secret, result.Password);
        Assert.Equal(SslMode.Require, result.SslMode);
        Assert.Equal(ChannelBinding.Require, result.ChannelBinding);
    }

    [Fact]
    public void Percent_encoded_credentials_and_explicit_ports_are_decoded()
    {
        var result = new NpgsqlConnectionStringBuilder(PostgresConnectionString.Normalize("App",
            "postgres://user%40corp:p%40ss%3Aword@db.example.com:6543/my%20db?sslmode=verify-full"));

        Assert.Equal("user@corp", result.Username);
        Assert.Equal("p@ss:word", result.Password);
        Assert.Equal(6543, result.Port);
        Assert.Equal("my db", result.Database);
        Assert.Equal(SslMode.VerifyFull, result.SslMode);
    }

    [Fact]
    public void Keyword_strings_pass_through()
    {
        var result = new NpgsqlConnectionStringBuilder(PostgresConnectionString.Normalize("App",
            $"Host=localhost;Port=55432;Database=brightline_app;Username=brightline;Password={Secret}"));

        Assert.Equal("localhost", result.Host);
        Assert.Equal(55432, result.Port);
        Assert.Equal(Secret, result.Password);
    }

    [Theory]
    [InlineData($"postgresql://u:{Secret}@host/db?sslmode=sometimes")]
    [InlineData($"Hots=host;Password={Secret}")]
    public void Invalid_values_fail_with_a_message_that_never_contains_the_value(string value)
    {
        var ex = Assert.Throws<InvalidOperationException>(() => PostgresConnectionString.Normalize("LegacyOrders", value));

        Assert.Contains("ConnectionStrings:LegacyOrders", ex.Message, StringComparison.Ordinal);
        Assert.DoesNotContain(Secret, ex.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public void Get_reads_the_current_configuration_and_requires_a_value()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:App"] = $"postgresql://app:{Secret}@db.example.com/brightline_app?sslmode=require",
        }).Build();

        var builder = new NpgsqlConnectionStringBuilder(PostgresConnectionString.Get(configuration, "App"));

        Assert.Equal("db.example.com", builder.Host);
        Assert.Equal("brightline_app", builder.Database);
        Assert.Contains("ConnectionStrings:Missing is required", Assert.Throws<InvalidOperationException>(() => PostgresConnectionString.Get(configuration, "Missing")).Message, StringComparison.Ordinal);
    }
}
