//! The words of the confirm before a bring-in copies (`super::NativeConfirm`), and the file
//! picker's title (`super::picker`), in English and Hindi by the app's language (`ui.language`).
//! Their review home is `ui/app/src/review/auto/registry-uc-bring-in-confirm.tsx` (BRING-30 to
//! BRING-38), where the
//! Hindi is provisional; a test fails when the two disagree. `{matter}` is the matter's name and
//! `{path}` an item's full path: the only parts of the dialog that are not these words.

use clauseo_host::BringInAsk;
use clauseo_protocol::Language;

use crate::dialogs::words::fill;

/// One language's words.
pub(super) struct Table {
    /// BRING-30: the title; `{matter}` is the matter's name.
    pub(super) title: &'static str,
    /// BRING-31: what happens, over the list of items.
    pub(super) message: &'static str,
    /// BRING-32: a file's line.
    pub(super) file: &'static str,
    /// BRING-33: a folder's line, one file in it.
    pub(super) folder_one: &'static str,
    /// BRING-34: a folder's line, `{n}` files in it.
    pub(super) folder_many: &'static str,
    /// BRING-35: the button that copies.
    pub(super) ok: &'static str,
    /// BRING-36: the button that copies nothing.
    pub(super) cancel: &'static str,
    /// BRING-37: the file picker's title; `{matter}` is the matter's name.
    pub(super) picker_title: &'static str,
    /// BRING-38: the file picker's title over Quick questions (the Scratch matter).
    pub(super) picker_title_quick: &'static str,
}

pub(super) const EN: Table = Table {
    title: "Bring a copy into “{matter}”?",
    message: "Clauseo will put a copy in this matter's folder, where it can read it and work \
              on it. The original stays where it is, unchanged.",
    file: "“{path}”",
    folder_one: "“{path}”, a folder with 1 file",
    folder_many: "“{path}”, a folder with {n} files",
    ok: "Bring in",
    cancel: "Cancel",
    picker_title: "Attach files to “{matter}”",
    picker_title_quick: "Attach files to Quick questions",
};

/// Provisional Hindi, for the copy review (module docs).
pub(super) const HI: Table = Table {
    title: "“{matter}” में एक कॉपी लाएँ?",
    message: "Clauseo इसकी एक कॉपी इस मामले के फ़ोल्डर में रखेगा, जहाँ वह इसे पढ़ सकेगा और इस पर \
              काम कर सकेगा। मूल जहाँ है वहीं रहेगा, बिना बदले।",
    file: "“{path}”",
    folder_one: "“{path}”, 1 फ़ाइल वाला फ़ोल्डर",
    folder_many: "“{path}”, {n} फ़ाइलों वाला फ़ोल्डर",
    ok: "ले आएँ",
    cancel: "रद्द करें",
    picker_title: "“{matter}” में फ़ाइलें जोड़ें",
    picker_title_quick: "त्वरित प्रश्न में फ़ाइलें जोड़ें",
};

/// The table for `language`.
pub(super) fn table(language: Language) -> &'static Table {
    match language {
        Language::En => &EN,
        Language::Hi => &HI,
    }
}

/// The confirm's words for one ask, in one language.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct BringInWords {
    /// The dialog's title.
    pub(crate) title: String,
    /// Its message: what happens, a blank line, then one line per item.
    pub(crate) message: String,
    /// The button that copies.
    pub(crate) ok: String,
    /// The button that copies nothing.
    pub(crate) cancel: String,
}

impl BringInWords {
    /// The words for `ask` in `language`.
    pub(crate) fn new(ask: &BringInAsk, language: Language) -> Self {
        let table = table(language);
        let lines: Vec<String> = ask
            .items
            .iter()
            .map(|item| {
                let n = item.files.to_string();
                let line = match (item.folder, item.files) {
                    (false, _) => table.file,
                    (true, 1) => table.folder_one,
                    (true, _) => table.folder_many,
                };
                fill(line, &[("path", &item.from), ("n", &n)])
            })
            .collect();
        Self {
            title: fill(table.title, &[("matter", &ask.matter)]),
            message: format!("{}\n\n{}", table.message, lines.join("\n")),
            ok: table.ok.to_owned(),
            cancel: table.cancel.to_owned(),
        }
    }
}
