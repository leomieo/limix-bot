use std::collections::{HashMap, HashSet};

#[derive(Default)]
pub struct PassageIndex {
    postings: HashMap<String, Vec<u32>>,
}

fn words(line: &str) -> impl Iterator<Item = &str> {
    line.split_ascii_whitespace()
}

impl PassageIndex {
    pub fn build(normalized: &str) -> Self {
        let mut postings = HashMap::<String, Vec<u32>>::new();
        for (line, passage) in normalized.split('\n').enumerate() {
            for term in words(passage) {
                let hits = postings.entry(term.to_owned()).or_default();
                if hits.last() != Some(&(line as u32)) {
                    hits.push(line as u32);
                }
            }
        }
        Self { postings }
    }

    pub fn search(&self, query: &str) -> Vec<u32> {
        let mut scores = HashMap::<u32, usize>::new();
        for term in words(query).collect::<HashSet<_>>() {
            if let Some(lines) = self.postings.get(term) {
                for &line in lines {
                    *scores.entry(line).or_default() += 1;
                }
            }
        }
        let mut hits: Vec<_> = scores.into_iter().collect();
        hits.sort_unstable_by_key(|&(line, hits)| (std::cmp::Reverse(hits), line));
        hits.iter().take(3).map(|&(line, _)| line).collect()
    }
}

#[test]
fn ranks_distinct_terms_and_resolves_ties_in_document_order() {
    let index = PassageIndex::build("đổi hàng\nđổi phí phí\nhàng phí đổi\nđổi phí");
    assert_eq!(index.search("đổi phí phí"), [1, 2, 3]);
    assert!(index.search("unlisted").is_empty());
}
