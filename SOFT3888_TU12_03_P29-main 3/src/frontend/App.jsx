import { BrowserRouter, Routes, Route } from "react-router-dom";
import HomePage from "./pages/HomePage";
import AnnotatePage from "./pages/AnnotatePage"

export default function App() {

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage/>} />
        <Route path="/annotate/:uid" element={<AnnotatePage/>}/>
      </Routes>
    </BrowserRouter>


  )
}


