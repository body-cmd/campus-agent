import json
from urllib.parse import urlsplit

import pytest

from app.campus import resolve_school_mentions, resources_for, school_directory
from app.tools import calculator, campus_lookup


def test_library_opening_hours_points_to_the_specific_official_page():
    for question in ("图书馆几点关门？", "  ＬＩＢＲＡＲＹ   HOURS  "):
        [result] = json.loads(campus_lookup(question, "gdut"))
        assert result["url"] == "https://library.gdut.edu.cn/bggk/kfsj.htm"


def test_lookup_localises_titles_for_a_non_chinese_language():
    [result] = json.loads(campus_lookup("牛津大学图书馆开放时间", language="en"))
    assert result["title"] == "University of Oxford — Library"
    assert result["description"] == "Library for University of Oxford"
    [chinese] = json.loads(campus_lookup("牛津大学图书馆开放时间"))
    assert chinese["title"] == "牛津大学博德利图书馆系统"


def test_lookup_combines_topics_and_deduplicates_synonyms():
    results = json.loads(campus_lookup("广工怎么选课、查我的成绩？校历和教学日历也想看"))
    assert [result["url"] for result in results] == [
        "https://jxfw.gdut.edu.cn/",
        "https://jwc.gdut.edu.cn/jxrl.htm",
    ]


def test_explicit_school_overrides_selection_and_aliases_have_boundaries():
    [result] = json.loads(campus_lookup("ＭＩＴ图书馆在哪？", "gdut"))
    assert urlsplit(result["url"]).hostname == "libraries.mit.edu"
    assert json.loads(campus_lookup("How do I admit a guest into the library?")) == []


def test_lookup_compares_schools_and_keeps_their_sources_separate():
    results = json.loads(campus_lookup("哈佛大学和清华大学的图书馆"))
    assert {urlsplit(result["url"]).hostname for result in results} == {
        "library.harvard.edu", "lib.tsinghua.edu.cn",
    }


def test_ambiguous_name_needs_a_school_name():
    mentions = resolve_school_mentions("南大图书馆在哪？")
    assert {school.name for school in mentions.ambiguous} >= {"南京大学", "南洋理工大学"}
    assert json.loads(campus_lookup("南大图书馆在哪？")) == []
    [resource] = json.loads(campus_lookup("南大（南京大学）的图书馆在哪？"))
    assert urlsplit(resource["url"]).hostname == "lib.nju.edu.cn"


@pytest.mark.parametrize("name", ["东北大学", "西北大学", "东南大学", "西南大学", "中南大学", "東北大學"])
@pytest.mark.parametrize("selected", [None, "gdut"])
def test_unlisted_school_does_not_match_an_embedded_alias_or_use_selection(name, selected):
    assert json.loads(campus_lookup(f"{name}图书馆在哪？", selected)) == []


@pytest.mark.parametrize("question", [
    "北大和东北大学的图书馆", "东北大学与北大的图书馆", "北大学生怎么查课表？", "北大怎么进大学图书馆？",
])
def test_standalone_alias_still_matches(question):
    [resource] = json.loads(campus_lookup(question))
    assert urlsplit(resource["url"]).hostname.endswith(".pku.edu.cn")


def test_harbin_institute_library_points_to_the_requested_campus():
    [main_library] = json.loads(campus_lookup("哈工大图书馆在哪？"))
    [weihai_library] = json.loads(campus_lookup("哈工大威海校区图书馆在哪？"))
    assert urlsplit(main_library["url"]).hostname == "www.hit.edu.cn"
    assert urlsplit(weihai_library["url"]).hostname == "lib.hitwh.edu.cn"


def test_lookup_does_not_invent_an_entry_for_unknown_topics():
    assert json.loads(campus_lookup("体育馆今天有没有羽毛球场地？")) == []
    assert json.loads(campus_lookup("我想找图书馆")) == []


def test_every_listed_school_has_distinct_secure_home_and_library_links():
    directory = school_directory()
    assert {school["id"] for school in directory} >= {"tsinghua", "gdut", "mit", "oxford", "nus"}
    assert {school["region"] for school in directory} >= {"中国内地", "北美洲", "欧洲", "亚洲", "大洋洲"}
    for school in directory:
        [homepage] = json.loads(campus_lookup("官网", school["id"]))
        [library] = json.loads(campus_lookup("图书馆", school["id"]))
        assert homepage["url"] != library["url"]
        official_urls = {resource.url for resource in resources_for(school["id"])}
        assert {homepage["url"], library["url"]} <= official_urls
        urls = [resource["url"] for resource in school["resources"]]
        assert len(urls) == len(set(urls))
        for url in urls:
            parts = urlsplit(url)
            assert parts.scheme == "https" and parts.hostname and parts.username is None


def test_domestic_and_overseas_coverage():
    directory = school_directory()
    assert len(directory) >= 100
    mainland = [school for school in directory if school["region"] == "中国内地"]
    assert len({s["area"]["name"] for s in mainland}) >= 17
    for school in directory:
        assert school["area"]["zone"]
        for name in (school["name"], school["english_name"]):
            found = resolve_school_mentions(name + "图书馆")
            assert [s.id for s in found.named] == [school["id"]]
            assert not found.ambiguous


@pytest.mark.parametrize(("message","domain"), [
    ("深大图书馆开放时间", "www.lib.szu.edu.cn"),
    ("厦大图书馆几点开门", "library.xmu.edu.cn"),
    ("华南理工大学图书馆", "www.lib.scut.edu.cn"),
    ("早稲田大学の図書館", "www.waseda.jp"),
    ("연세대학교 도서관", "library.yonsei.ac.kr"),
    ("Biblioteca Universidad de Chile", "uchile.cl"),
    ("TU Delft bibliotheek", "www.tudelft.nl"),
    ("McGill library hours", "www.mcgill.ca"),
    ("UNSW library hours", "www.library.unsw.edu.au"),
    ("Perpustakaan Universiti Malaya", "umlib.um.edu.my"),
])
def test_new_school_lookups(message, domain):
    [result] = json.loads(campus_lookup(message, "gdut"))
    assert urlsplit(result["url"]).hostname == domain
    assert "图书馆" in result["title"]


@pytest.mark.parametrize(("expression", "answer"), [("  -5 + 3  ", "-2"), ("+(2×9)÷3", "6.0")])
def test_calculator_accepts_common_arithmetic_notation(expression, answer):
    assert calculator(expression) == answer


@pytest.mark.parametrize("expression", ["True + 2", "(-4)**0.5", "1/0"])
def test_calculator_reports_unsupported_or_undefined_arithmetic(expression):
    assert calculator(expression).startswith("could not parse expression:")


def test_library_and_calendar_coverage_and_official_hosts():
    # Some homepage URLs include a language or portal subdomain.
    roots = {"dartmouth": "dartmouth.edu", "snu": "snu.ac.kr", "usp": "usp.br"}
    missing_calendars = set()
    for school in school_directory():
        services = school["services"]
        school_id = school["id"]
        root = roots.get(school_id, urlsplit(services["homepage"]).hostname.removeprefix("www."))
        assert "library" in services, school_id
        if "calendar" not in services:
            missing_calendars.add(school_id)
        for topic in ("library", "calendar"):
            if topic in services:
                host = urlsplit(services[topic]).hostname
                assert host == root or host.endswith("." + root), (school_id, topic, host)

    # New verified calendars can close these gaps without changing the test.
    assert missing_calendars <= {
        "ecnu", "sdu", "cqu", "lzu", "uonbi", "princeton",
    }


def test_verified_calendar_directory_and_service_hall():
    services = {school["id"]: school["services"] for school in school_directory()}
    assert services["cau"]["calendar"] == "https://jwc.cau.edu.cn/col/col41137/index.html"
    assert services["scu"]["portal"] == "https://my.scu.edu.cn/"


@pytest.mark.parametrize(("school_id", "topic", "url"), [
    ("jlu", "calendar", "https://jwc.jlu.edu.cn/jxrl.htm"),
    ("umacau", "calendar", "https://reg.um.edu.mo/university-almanac/"),
    ("ntu-taiwan", "portal", "https://www.cc.ntu.edu.tw/chinese/services/serv_e05.asp"),
    ("harvard", "calendar", "https://events.college.harvard.edu/academic_calendar/"),
    ("dartmouth", "library", "https://researchguides.dartmouth.edu/"),
])
def test_audited_directory_links(school_id, topic, url):
    school = next(row for row in school_directory() if row["id"] == school_id)
    assert school["services"][topic] == url


def test_gdut_alias_before_university_town():
    question = "广工大学城校区每天图书馆几点闭馆？"
    mentions = resolve_school_mentions(question)
    assert not mentions.unlisted
    assert [school.id for school in mentions.named] == ["gdut"]
    [result] = json.loads(campus_lookup(question, "pku"))
    assert result["url"] == "https://library.gdut.edu.cn/bggk/kfsj.htm"


def test_library_closing_synonyms_at_university_town():
    for verb in ("关门", "闭馆"):
        [result] = json.loads(campus_lookup(f"广工大学城图书馆几点{verb}？"))
        assert result["url"] == "https://library.gdut.edu.cn/bggk/kfsj.htm"


def test_unlisted_full_name_without_alias_blocks_selected_school():
    for name in ("嘉应学院", "广东药科大学"):
        question = f"{name}的官网在哪里？"
        assert resolve_school_mentions(question).unlisted
        assert json.loads(campus_lookup(question, "gdut")) == []
        assert resolve_school_mentions(f"北京大学和{name}的官网").unlisted
        assert resolve_school_mentions(f"{name}和北京大学的官网").unlisted
