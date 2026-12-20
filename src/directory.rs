use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

#[derive(Clone, Deserialize, Serialize)]
pub struct Area {
    name: String,
    en: String,
    zone: String,
}

#[derive(Deserialize)]
struct AreaGroup {
    ids: Vec<String>,
    #[serde(flatten)]
    area: Area,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct Resource {
    #[serde(skip_serializing)]
    topic: String,
    title: String,
    url: String,
    description: String,
}

#[derive(Deserialize, Serialize)]
pub struct School {
    pub id: String,
    name: String,
    english_name: String,
    #[serde(skip_deserializing)]
    names: BTreeMap<String, String>,
    region: String,
    aliases: Vec<String>,
    pub resources: Vec<Resource>,
    #[serde(skip_deserializing)]
    services: BTreeMap<String, String>,
    #[serde(skip_deserializing)]
    area: Option<Area>,
}

impl School {
    pub fn matches(&self, query: &str, service: &str) -> bool {
        if !service.is_empty() && !self.services.contains_key(service) {
            return false;
        }
        let fields = [&self.id, &self.name, &self.english_name, &self.region];
        fields
            .into_iter()
            .chain(&self.aliases)
            .chain(self.area.iter().flat_map(|area| [&area.name, &area.en]))
            .any(|s| s.to_lowercase().contains(query))
    }
}

pub fn load() -> Result<Vec<School>, Box<dyn std::error::Error>> {
    let mut areas = HashMap::new();
    for group in serde_json::from_str::<Vec<AreaGroup>>(include_str!("../app/school_areas.json"))? {
        for id in group.ids {
            if areas.insert(id.clone(), group.area.clone()).is_some() {
                return Err(format!("Duplicate area for {id}").into());
            }
        }
    }
    let mut names: HashMap<String, BTreeMap<String, String>> =
        serde_json::from_str(include_str!("../app/school_names.json"))?;
    let mut schools = HashMap::new();
    for source in [
        include_str!("../app/schools_gdut.json"),
        include_str!("../app/schools_china.json"),
        include_str!("../app/schools_world.json"),
        include_str!("../app/schools_extended.json"),
    ] {
        for mut school in serde_json::from_str::<Vec<School>>(source)? {
            let id = school.id.clone();
            school.names = names.remove(&id).unwrap_or_default();
            school.names.retain(|_, name| !name.trim().is_empty());
            school.area = Some(
                areas
                    .remove(&id)
                    .ok_or_else(|| format!("Unknown or duplicate school {id}"))?,
            );
            for link in &school.resources {
                if school
                    .services
                    .insert(link.topic.clone(), link.url.clone())
                    .is_some()
                {
                    return Err(format!("Duplicate topic for {id}: {}", link.topic).into());
                }
            }
            schools.insert(id, school);
        }
    }
    let mut result = Vec::new();
    for id in include_str!("../app/school_order.txt").split_whitespace() {
        result.push(
            schools
                .remove(id)
                .ok_or_else(|| format!("Invalid school order: {id}"))?,
        );
    }
    if !schools.is_empty() || !areas.is_empty() {
        return Err("School order, areas and catalog must cover the same schools".into());
    }
    Ok(result)
}

#[test]
fn directory_contract() {
    let schools = load().unwrap();
    assert_eq!(schools[0].id, "tsinghua");
    assert!(schools.len() >= 100);
    for (query, id) in [
        ("广工", "gdut"),
        ("harvard", "harvard"),
        ("清华", "tsinghua"),
    ] {
        assert!(schools
            .iter()
            .any(|s| s.id == id && s.matches(query, "library")));
    }
    assert!(schools.iter().all(|s| !s.matches("", "missing")));
    assert!(serde_json::to_value(&schools[0]).unwrap()["resources"][0]
        .get("topic")
        .is_none());
    assert_eq!(serde_json::to_value(&schools[0]).unwrap()["names"]["ja"], "清華大学");
}
