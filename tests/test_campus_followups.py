from unittest import TestCase

from app.campus import SCHOOLS, chat_school, find_resources, resolve_school_mentions, school_choices


class LibraryFollowUps(TestCase):
    def test_short_school_switch_after_clarification(self):
        history = ["南大呢？", "MIT 图书馆"]
        for name, school_id in [("南京大学", "nju"), ("南洋理工大学", "ntu-sg")]:
            with self.subTest(name=name):
                self.assertEqual(find_resources(name, "gdut", recent_questions=history),
                                 (SCHOOLS[school_id].resources["library"],))
                answered = [name, *history]
                question = "几点开门？"
                school = chat_school(question, "gdut", resolve_school_mentions(question), answered)
                self.assertEqual(school, school_id)
                self.assertEqual(find_resources(question, school, recent_questions=answered),
                                 find_resources(name + "图书馆开放时间"))
        self.assertEqual(find_resources("清华大学", recent_questions=history), find_resources("清华官网"))
        self.assertEqual(find_resources("南京大学", recent_questions=["南大呢？", "几点了？", "MIT 图书馆"]),
                         find_resources("南京大学官网"))

    def test_school_supplied_after_a_service_question(self):
        for previous, answer, expected in [
            ("图书馆在哪？", "南京大学", "南京大学图书馆"),
            ("Library hours?", "MIT", "MIT library hours"),
            ("校历", "清华", "清华校历"),
            ("图书馆和校历", "清华", "清华官网"),
            ("图书馆在哪？", "南京大学官网", "南京大学官网"),
            ("图书馆在哪？", "南大", None),
        ]:
            with self.subTest(previous=previous, answer=answer):
                links = find_resources(answer, recent_questions=[previous])
                self.assertEqual(links, find_resources(expected) if expected else ())

    def test_school_completion_at_history_limit(self):
        history = ["MIT", "图书馆在哪？", "现在几点？", "清华大学", "校历", "南大"]
        self.assertEqual(find_resources("几点关门？", "mit", recent_questions=history),
                         find_resources("MIT library hours"))
        self.assertEqual(find_resources("清华呢？", recent_questions=history), find_resources("清华图书馆"))
        self.assertEqual(find_resources("MIT", recent_questions=["现在几点？", "图书馆在哪？"]),
                         find_resources("MIT 官网"))

    def test_buttons_resolve_only_one_ambiguous_reference(self):
        question = "南大图书馆"
        choices = school_choices(question, resolve_school_mentions(question))
        self.assertCountEqual(choices, ["nju", "ntu-sg"])
        for school_id in choices:
            school = SCHOOLS[school_id]
            for label in (school.name, school.english_name):
                self.assertEqual(find_resources(label, recent_questions=[question]), (school.resources["library"],))
        for text in ["南京大学图书馆", "南大和清华大学图书馆", "南大和南大"]:
            self.assertFalse(school_choices(text, resolve_school_mentions(text)))

    def test_ambiguous_school_clarification(self):
        for previous, answer, expected in [
            ("南大图书馆", "南京大学", "南京大学图书馆"),
            ("南大图书馆", "南洋理工大学。", "南洋理工大学图书馆"),
            ("南大校历", "NJU", "南京大学校历"),
            ("南大图书馆", "南京大学官网", "南京大学官网"),
            ("南大图书馆", "清华大学", "清华大学官网"),
            ("南大和清华大学的图书馆", "南京大学", "南京大学官网"),
        ]:
            with self.subTest(previous=previous, answer=answer):
                result = find_resources(answer, "gdut", recent_questions=[previous])
                self.assertTrue(result)
                self.assertEqual(result, find_resources(expected))

    def test_hours_after_clarification(self):
        history = ["南京大学", "南大图书馆"]
        question = "几点开门？"
        school = chat_school(question, "gdut", resolve_school_mentions(question), history)
        self.assertEqual(school, "nju")
        self.assertEqual(find_resources(question, school, recent_questions=history),
                         find_resources("南京大学图书馆开放时间"))
        self.assertEqual(find_resources("清华呢？", recent_questions=history), find_resources("清华图书馆"))

    def test_library_follow_up_uses_latest_explicit_school(self):
        question = "那图书馆呢？"
        school = chat_school(question, "gdut", resolve_school_mentions(question), ["MIT library hours", "清华大学"])
        self.assertEqual(school, "mit")
        self.assertEqual(find_resources(question, school), find_resources("MIT library"))

    def test_selected_school_and_conversation(self):
        for selected, history, question, expected in [
            ("gdut", ["MIT 图书馆"], "几点开门？", "mit"),
            ("gdut", ["MIT library", "What about Tsinghua?"], "When does it close?", "tsinghua"),
            ("gdut", ["MIT 图书馆", "几点开门？"], "几点关门？", "mit"),
            ("gdut", ["MIT 官网", "图书馆"], "几点开门？", "gdut"),
            (None, ["MIT 官网", "图书馆"], "几点开门？", "mit"),
            ("gdut", ["MIT 图书馆"], "校历", "gdut"),
        ]:
            with self.subTest(history=history, question=question, selected=selected):
                school = chat_school(question, selected, resolve_school_mentions(question), reversed(history))
                self.assertEqual(school, expected)
                if question != "校历":
                    result, = find_resources(question, school, recent_questions=reversed(history))
                    self.assertEqual(result, find_resources("图书馆开放时间", expected)[0])

    def test_hours_and_school_switches(self):
        mit = "https://libraries.mit.edu/hours/"
        gdut = "https://library.gdut.edu.cn/bggk/kfsj.htm"
        for history, question, expected in [
            (["广工图书馆"], "几点开门？", gdut),
            (["MIT library"], "When does it close?", mit),
            (["广工图书馆", "MIT 呢？"], "开放时间呢？", mit),
            (["MIT 图书馆", "几点关门？"], "广工呢？", gdut),
            (["MIT 图书馆", "几点开门？"], "清华呢？", "https://lib.tsinghua.edu.cn/kgsj.htm"),
            (["MIT 图书馆", "几点开门？"], "北大呢？", "https://www.lib.pku.edu.cn/"),
        ]:
            with self.subTest(history=history, question=question):
                school = "gdut" if history == ["广工图书馆"] else "mit"
                results = find_resources(question, school, recent_questions=reversed(history))
                self.assertEqual([entry.url for entry in results], [expected])

    def test_no_unrelated_hours(self):
        for history, question in [
            ([], "几点开门？"),
            (["MIT 图书馆"], "现在几点？"),
            (["MIT 图书馆"], "食堂几点关门？"),
            (["MIT 图书馆", "现在几点？"], "几点开门？"),
            (["MIT 图书馆和校历"], "几点开门？"),
            (["MIT 校历"], "几点开门？"),
            (["南大图书馆"], "几点开门？"),
        ]:
            with self.subTest(history=history, question=question):
                self.assertFalse(find_resources(question, "mit", recent_questions=reversed(history)))
