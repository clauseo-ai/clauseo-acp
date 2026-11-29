//! A screenshot made fit for the agent: the platform's PNG read into RGBA, scaled down so its
//! long edge is at most [`MAX_EDGE`] px by an area average, and written again as PNG. Pure.

use std::io::Cursor;

/// The longest edge an image the agent takes may have (the host's limit).
pub(crate) const MAX_EDGE: u32 = clauseo_host::views::MAX_SCREENSHOT_EDGE;

/// An image as 8-bit RGBA rows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Rgba {
    /// Pixels across.
    pub(super) width: u32,
    /// Pixels down.
    pub(super) height: u32,
    /// `width * height * 4` bytes, row by row.
    pub(super) pixels: Vec<u8>,
}

/// `png`, its top `keep` of every `of` rows kept ([`cut_rows`]), scaled to fit [`MAX_EDGE`] and
/// written again; `None` when it does not decode or is empty.
pub(super) fn fit_png(png: &[u8], keep: u32, of: u32) -> Option<Vec<u8>> {
    encode(&fit(cut_rows(decode(png)?, keep, of), MAX_EDGE))
}

/// `image` cut to its top `keep / of` (rounded, at least one row): the page's own height of a
/// webview taller than it, whatever the screen's scale. Whole when `keep` is 0 or at least
/// `of`.
pub(super) fn cut_rows(mut image: Rgba, keep: u32, of: u32) -> Rgba {
    if keep == 0 || keep >= of {
        return image;
    }
    let rows = (u64::from(image.height) * u64::from(keep) + u64::from(of) / 2) / u64::from(of);
    let rows = u32::try_from(rows)
        .unwrap_or(image.height)
        .clamp(1, image.height);
    let bytes = u64::from(rows) * u64::from(image.width) * 4;
    image
        .pixels
        .truncate(usize::try_from(bytes).unwrap_or(image.pixels.len()));
    image.height = rows;
    image
}

/// `png` as RGBA: palettes expanded, 16-bit samples cut to 8, grey spread over red, green and
/// blue, a missing alpha opaque.
pub(super) fn decode(png: &[u8]) -> Option<Rgba> {
    let mut decoder = png::Decoder::new(Cursor::new(png));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().ok()?;
    let mut buffer = vec![0; reader.output_buffer_size()?];
    let info = reader.next_frame(&mut buffer).ok()?;
    if info.width == 0 || info.height == 0 || info.bit_depth != png::BitDepth::Eight {
        return None;
    }
    let channels = match info.color_type {
        png::ColorType::Grayscale => 1,
        png::ColorType::GrayscaleAlpha => 2,
        png::ColorType::Rgb => 3,
        png::ColorType::Rgba => 4,
        png::ColorType::Indexed => return None,
    };
    let row = usize::try_from(info.width).ok()? * channels;
    let mut pixels = Vec::with_capacity(row / channels * usize::try_from(info.height).ok()? * 4);
    for line in buffer
        .chunks(info.line_size)
        .take(usize::try_from(info.height).ok()?)
    {
        for pixel in line.get(..row)?.chunks_exact(channels) {
            let rgba = match *pixel {
                [grey] => [grey, grey, grey, u8::MAX],
                [grey, alpha] => [grey, grey, grey, alpha],
                [red, green, blue] => [red, green, blue, u8::MAX],
                [red, green, blue, alpha] => [red, green, blue, alpha],
                _ => return None,
            };
            pixels.extend_from_slice(&rgba);
        }
    }
    Some(Rgba {
        width: info.width,
        height: info.height,
        pixels,
    })
}

/// The size `width` by `height` takes to fit `max_edge`: the same when it fits, else scaled so
/// the long edge is `max_edge`, the short one rounded and at least 1.
pub(super) fn fitted(width: u32, height: u32, max_edge: u32) -> (u32, u32) {
    let long = width.max(height);
    if long <= max_edge || long == 0 {
        return (width, height);
    }
    let scale = |side: u32| {
        let scaled =
            (u64::from(side) * u64::from(max_edge) + u64::from(long) / 2) / u64::from(long);
        u32::try_from(scaled).unwrap_or(max_edge).clamp(1, max_edge)
    };
    (scale(width), scale(height))
}

/// `image` scaled down to fit `max_edge` ([`fitted`]): each new pixel the average of the source
/// pixels it covers. An image that fits is returned as it is.
pub(super) fn fit(image: Rgba, max_edge: u32) -> Rgba {
    let (width, height) = fitted(image.width, image.height, max_edge);
    if (width, height) == (image.width, image.height) {
        return image;
    }
    let span = |index: u32, to: u32, from: u32| {
        let start = u64::from(index) * u64::from(from) / u64::from(to);
        let end = (u64::from(index + 1) * u64::from(from) / u64::from(to)).max(start + 1);
        (start, end.min(u64::from(from)))
    };
    let source_width = u64::from(image.width);
    let mut pixels =
        Vec::with_capacity(usize::try_from(u64::from(width) * u64::from(height) * 4).unwrap_or(0));
    for y in 0..height {
        let (top, bottom) = span(y, height, image.height);
        for x in 0..width {
            let (left, right) = span(x, width, image.width);
            let mut sums = [0_u64; 4];
            for row in top..bottom {
                let start = usize::try_from((row * source_width + left) * 4).unwrap_or(0);
                let end = usize::try_from((row * source_width + right) * 4).unwrap_or(0);
                for pixel in image
                    .pixels
                    .get(start..end)
                    .unwrap_or(&[])
                    .as_chunks::<4>()
                    .0
                {
                    for (sum, &sample) in sums.iter_mut().zip(pixel) {
                        *sum += u64::from(sample);
                    }
                }
            }
            let count = (bottom - top) * (right - left);
            for sum in sums {
                let average = (sum + count / 2) / count.max(1);
                pixels.push(u8::try_from(average).unwrap_or(u8::MAX));
            }
        }
    }
    Rgba {
        width,
        height,
        pixels,
    }
}

/// `image` as an 8-bit RGBA PNG; `None` when the encoder fails (it writes to memory, so only on
/// a size its pixels do not match).
pub(super) fn encode(image: &Rgba) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, image.width, image.height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header().ok()?;
    writer.write_image_data(&image.pixels).ok()?;
    writer.finish().ok()?;
    Some(out)
}
