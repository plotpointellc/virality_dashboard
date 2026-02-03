import { useNavigate } from 'react-router-dom';
import '../styles/Dashboard.css';

function Home () {
    const navigate = useNavigate();
    return (
        <div>
            <h1>Welcome to the Writer Intelligence</h1>

            <div className='link' onClick={() => navigate('/virality_evaluator_with_rewrite')}><b>virality-evaluator</b></div>
            <div className='link' onClick={() => navigate('/virality_evaluator_with_metrics')}><b>virality-evaluator-with-metrics</b></div>
            <div className='link' onClick={() => navigate('/title_generator')}><b>title-generator</b></div>
            <div className='link' onClick={() => navigate('/batch_title_generator')}><b>batch-title-generator</b></div>
            
        </div>
    );
};

export default Home;