import Home from "./pages/Home"
import StoryPredictorPage from "./pages/chat-1"
import StoryViralityWithMetricsPage from "./pages/chat-2"
import TitleGeneratorPage from "./pages/chat-3"
import BatchTitleGeneratorPage from "./pages/chat-4"


import { BrowserRouter as Router, Routes, Route } from "react-router-dom"

function App() {

	return (
		<Router>
			<Routes>
				<Route path="/" element={<Home />} />
				<Route path="/virality_evaluator_with_rewrite" element={<StoryPredictorPage />} />
				<Route path="/virality_evaluator_with_metrics" element={<StoryViralityWithMetricsPage />} />
				<Route path="/title_generator" element={<TitleGeneratorPage />} />
				<Route path="/batch_title_generator" element={<BatchTitleGeneratorPage />} />
				
			</Routes>
		</Router>
	)
}

export default App