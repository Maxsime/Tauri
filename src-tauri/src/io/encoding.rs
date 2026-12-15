use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TextEncoding {
    Utf8,
    Utf8Bom,
    Utf16Le,
    Utf16Be,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LineEnding {
    Lf,
    Crlf,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DecodedText {
    /// Always LF-normalised so the UI never has to care about CRLF.
    pub text: String,
    pub encoding: TextEncoding,
    pub line_ending: LineEnding,
    /// True when invalid UTF-8 sequences were replaced: saving would alter the file.
    pub lossy: bool,
}

pub fn decode(bytes: &[u8]) -> DecodedText {
    let (raw, encoding, lossy) = decode_raw(bytes);
    let line_ending = detect_line_ending(&raw);
    let text = if raw.contains('\r') {
        raw.replace("\r\n", "\n")
    } else {
        raw
    };
    DecodedText {
        text,
        encoding,
        line_ending,
        lossy,
    }
}

pub fn encode(text: &str, encoding: TextEncoding, line_ending: LineEnding) -> Vec<u8> {
    let normalised = text.replace("\r\n", "\n");
    let body = match line_ending {
        LineEnding::Lf => normalised,
        LineEnding::Crlf => normalised.replace('\n', "\r\n"),
    };
    match encoding {
        TextEncoding::Utf8 => body.into_bytes(),
        TextEncoding::Utf8Bom => {
            let mut out = vec![0xEF, 0xBB, 0xBF];
            out.extend_from_slice(body.as_bytes());
            out
        }
        TextEncoding::Utf16Le => {
            let mut out = vec![0xFF, 0xFE];
            for unit in body.encode_utf16() {
                out.extend_from_slice(&unit.to_le_bytes());
            }
            out
        }
        TextEncoding::Utf16Be => {
            let mut out = vec![0xFE, 0xFF];
            for unit in body.encode_utf16() {
                out.extend_from_slice(&unit.to_be_bytes());
            }
            out
        }
    }
}

fn decode_raw(bytes: &[u8]) -> (String, TextEncoding, bool) {
    if let Some(rest) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        let (s, lossy) = utf8(rest);
        return (s, TextEncoding::Utf8Bom, lossy);
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return utf16(rest, false);
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        return utf16(rest, true);
    }
    if let Some(big_endian) = sniff_utf16(bytes) {
        return utf16(bytes, big_endian);
    }
    let (s, lossy) = utf8(bytes);
    (s, TextEncoding::Utf8, lossy)
}

fn utf8(bytes: &[u8]) -> (String, bool) {
    match std::str::from_utf8(bytes) {
        Ok(s) => (s.to_owned(), false),
        Err(_) => (String::from_utf8_lossy(bytes).into_owned(), true),
    }
}

fn utf16(bytes: &[u8], big_endian: bool) -> (String, TextEncoding, bool) {
    let units = bytes.chunks(2).map(|c| {
        let pair = [c[0], *c.get(1).unwrap_or(&0)];
        if big_endian {
            u16::from_be_bytes(pair)
        } else {
            u16::from_le_bytes(pair)
        }
    });
    let mut lossy = !bytes.len().is_multiple_of(2);
    let text: String = char::decode_utf16(units)
        .map(|r| {
            r.unwrap_or_else(|_| {
                lossy = true;
                char::REPLACEMENT_CHARACTER
            })
        })
        .collect();
    let enc = if big_endian {
        TextEncoding::Utf16Be
    } else {
        TextEncoding::Utf16Le
    };
    (text, enc, lossy)
}

/// BOM-less UTF-16: ASCII-heavy text leaves NUL bytes on one parity only.
fn sniff_utf16(bytes: &[u8]) -> Option<bool> {
    let sample = &bytes[..bytes.len().min(4096)];
    if sample.len() < 4 || !sample.len().is_multiple_of(2) {
        return None;
    }
    let pairs = sample.len() / 2;
    let even_nul = sample.iter().step_by(2).filter(|b| **b == 0).count();
    let odd_nul = sample
        .iter()
        .skip(1)
        .step_by(2)
        .filter(|b| **b == 0)
        .count();
    if odd_nul * 10 >= pairs * 7 && even_nul * 10 < pairs {
        Some(false)
    } else if even_nul * 10 >= pairs * 7 && odd_nul * 10 < pairs {
        Some(true)
    } else {
        None
    }
}

fn detect_line_ending(text: &str) -> LineEnding {
    let crlf = text.matches("\r\n").count();
    let lf = text.matches('\n').count();
    // Majority wins for mixed files; ties keep the Windows default.
    if crlf > 0 && crlf * 2 >= lf {
        LineEnding::Crlf
    } else {
        LineEnding::Lf
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = "# Titre\n\nÉté, ∑ et 漢字 😀\n";

    fn roundtrip(enc: TextEncoding, le: LineEnding) {
        let bytes = encode(SAMPLE, enc, le);
        let d = decode(&bytes);
        assert_eq!(d.text, SAMPLE);
        assert_eq!(d.encoding, enc);
        assert_eq!(d.line_ending, le);
        assert!(!d.lossy);
        assert_eq!(encode(&d.text, d.encoding, d.line_ending), bytes);
    }

    #[test]
    fn roundtrips_every_encoding_and_line_ending() {
        for enc in [
            TextEncoding::Utf8,
            TextEncoding::Utf8Bom,
            TextEncoding::Utf16Le,
            TextEncoding::Utf16Be,
        ] {
            roundtrip(enc, LineEnding::Lf);
            roundtrip(enc, LineEnding::Crlf);
        }
    }

    #[test]
    fn sniffs_utf16_without_bom() {
        let mut le = Vec::new();
        let mut be = Vec::new();
        for u in "hello world\n".encode_utf16() {
            le.extend_from_slice(&u.to_le_bytes());
            be.extend_from_slice(&u.to_be_bytes());
        }
        assert_eq!(decode(&le).encoding, TextEncoding::Utf16Le);
        assert_eq!(decode(&be).encoding, TextEncoding::Utf16Be);
        assert_eq!(decode(&be).text, "hello world\n");
    }

    #[test]
    fn invalid_utf8_is_flagged_lossy() {
        let d = decode(&[b'a', 0xC3, b'b']);
        assert!(d.lossy);
        assert_eq!(d.encoding, TextEncoding::Utf8);
    }

    #[test]
    fn kit_fixtures_decode() {
        let dir =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/markdown");
        for name in ["demo.md", "annexe.md"] {
            let bytes = std::fs::read(dir.join(name)).expect("fixture present");
            let d = decode(&bytes);
            assert!(!d.lossy, "{name}");
            assert_eq!(encode(&d.text, d.encoding, d.line_ending), bytes, "{name}");
        }
    }
}
